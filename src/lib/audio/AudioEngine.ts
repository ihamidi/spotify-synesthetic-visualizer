import { AUDIO_FFT_SIZE, SpectralAnalyzer } from './analysis'
import type { AudioFrame } from './analysis'

export type AudioCaptureKind = 'system' | 'input'

export interface ActiveCapture {
  kind: AudioCaptureKind
  deviceId: string | null
  label: string
}

export type AudioCaptureErrorCode =
  | 'unsupported'
  | 'insecure-context'
  | 'permission-denied'
  | 'cancelled'
  | 'no-audio-track'
  | 'not-found'
  | 'device-busy'
  | 'audio-context'
  | 'unknown'

export class AudioCaptureError extends Error {
  readonly code: AudioCaptureErrorCode

  constructor(code: AudioCaptureErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'AudioCaptureError'
    this.code = code
  }
}

export interface AudioInputDevice {
  deviceId: string
  label: string
}

export function isWebAudioSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.AudioContext === 'function'
}

export function isSystemAudioSupported(): boolean {
  return (
    isWebAudioSupported() &&
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getDisplayMedia === 'function'
  )
}

export function isInputCaptureSupported(): boolean {
  return (
    isWebAudioSupported() &&
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function'
  )
}

/** Enumerate selectable audio inputs (microphones, line-in, Stereo Mix, virtual cables...). */
export async function listAudioInputDevices(): Promise<AudioInputDevice[]> {
  if (typeof navigator === 'undefined' || typeof navigator.mediaDevices?.enumerateDevices !== 'function') {
    return []
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices()
    const seen = new Set<string>()
    const result: AudioInputDevice[] = []
    let unnamedCount = 0

    for (const device of devices) {
      if (device.kind !== 'audioinput' || !device.deviceId || seen.has(device.deviceId)) continue
      seen.add(device.deviceId)
      unnamedCount += 1
      const fallbackLabel =
        device.deviceId === 'default' ? 'System default input' : `Audio input ${unnamedCount}`
      result.push({
        deviceId: device.deviceId,
        label: device.label.trim() || fallbackLabel,
      })
    }

    return result.sort((a, b) => {
      if (a.deviceId === 'default') return -1
      if (b.deviceId === 'default') return 1
      return a.label.localeCompare(b.label)
    })
  } catch {
    return []
  }
}

interface ExtendedDisplayMediaOptions extends DisplayMediaStreamOptions {
  systemAudio?: 'include' | 'exclude'
  selfBrowserSurface?: 'include' | 'exclude'
  surfaceSwitching?: 'include' | 'exclude'
  monitorTypeSurfaces?: 'include' | 'exclude'
}

export class AudioEngine {
  private readonly analyzer = new SpectralAnalyzer()
  private readonly loopBound: (now: number) => void

  private ctx: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private sourceNode: MediaStreamAudioSourceNode | null = null
  private stream: MediaStream | null = null
  private activeCapture: ActiveCapture | null = null
  private freqBytes = new Uint8Array(AUDIO_FFT_SIZE / 2)
  private timeBytes = new Float32Array(AUDIO_FFT_SIZE)
  private rafId = 0
  private onEnded: (() => void) | null = null

  constructor() {
    this.loopBound = (now: number) => this.tick(now)
  }

  /** Mutable latest analysis frame; valid even when capture is idle (all zeros). */
  get frame(): AudioFrame {
    return this.analyzer.frame
  }

  get capture(): ActiveCapture | null {
    return this.activeCapture
  }

  /** Called when capture ends outside our control (e.g. the browser's "Stop sharing" bar). */
  setEndedHandler(handler: (() => void) | null): void {
    this.onEnded = handler
  }

  async startSystemAudio(): Promise<ActiveCapture> {
    this.assertCanCapture()
    const mediaDevices = navigator.mediaDevices
    if (typeof mediaDevices.getDisplayMedia !== 'function') {
      throw new AudioCaptureError('unsupported', 'This browser does not support system audio capture.')
    }

    // Create/resume the AudioContext while we still have user activation.
    await this.ensureContext()

    const constraints: ExtendedDisplayMediaOptions = {
      video: {
        displaySurface: 'monitor',
        frameRate: { ideal: 1 },
        width: { ideal: 640 },
        height: { ideal: 360 },
      },
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: { ideal: 2 },
      },
      systemAudio: 'include',
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'include',
      monitorTypeSurfaces: 'include',
    }

    let stream: MediaStream
    try {
      stream = await mediaDevices.getDisplayMedia(constraints)
    } catch (error) {
      await this.suspendIfIdle()
      throw this.mapMediaError(error, 'system')
    }

    const audioTracks = stream.getAudioTracks()
    if (audioTracks.length === 0) {
      stream.getTracks().forEach((track) => track.stop())
      await this.suspendIfIdle()
      throw new AudioCaptureError(
        'no-audio-track',
        'No audio was shared. Start again, pick your screen or the Spotify tab, and switch on "Share system audio" (or "Share tab audio").',
      )
    }

    // The video track is only required to obtain audio through getDisplayMedia.
    stream.getVideoTracks().forEach((track) => {
      track.stop()
      stream.removeTrack(track)
    })

    const capture: ActiveCapture = { kind: 'system', deviceId: null, label: 'System audio' }
    try {
      await this.attach(stream, capture)
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop())
      await this.suspendIfIdle()
      throw error
    }
    return capture
  }

  async startInput(deviceId: string): Promise<ActiveCapture> {
    this.assertCanCapture()
    const mediaDevices = navigator.mediaDevices
    if (typeof mediaDevices.getUserMedia !== 'function') {
      throw new AudioCaptureError('unsupported', 'This browser does not support microphone capture.')
    }

    await this.ensureContext()

    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    }
    if (deviceId && deviceId !== 'default') {
      audioConstraints.deviceId = { exact: deviceId }
    }

    let stream: MediaStream
    try {
      stream = await mediaDevices.getUserMedia({ audio: audioConstraints, video: false })
    } catch (error) {
      await this.suspendIfIdle()
      throw this.mapMediaError(error, 'input')
    }

    const track = stream.getAudioTracks()[0]
    if (!track) {
      stream.getTracks().forEach((item) => item.stop())
      await this.suspendIfIdle()
      throw new AudioCaptureError('no-audio-track', 'The selected audio input did not return an audio track.')
    }

    const capture: ActiveCapture = {
      kind: 'input',
      deviceId: deviceId || 'default',
      label: track.label.trim() || 'Audio input',
    }
    try {
      await this.attach(stream, capture)
    } catch (error) {
      stream.getTracks().forEach((item) => item.stop())
      await this.suspendIfIdle()
      throw error
    }
    return capture
  }

  /** Stop capture and reset analysis without closing the AudioContext. */
  stop(): void {
    this.detachCurrent()
    void this.suspendIfIdle()
  }

  /** Stop capture and close the AudioContext. The engine can be started again afterwards. */
  dispose(): void {
    this.onEnded = null
    this.detachCurrent()
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => undefined)
    }
    this.ctx = null
    this.analyser = null
  }

  private assertCanCapture(): void {
    if (!isWebAudioSupported()) {
      throw new AudioCaptureError('unsupported', 'This browser does not support the Web Audio API.')
    }
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      throw new AudioCaptureError(
        'insecure-context',
        'Audio capture needs a secure context. Open the app at localhost or over HTTPS.',
      )
    }
    const mediaDevices = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices
    if (!mediaDevices) {
      throw new AudioCaptureError('unsupported', 'This browser does not expose media capture APIs.')
    }
  }

  private async ensureContext(): Promise<AudioContext> {
    if (!this.ctx || this.ctx.state === 'closed') {
      try {
        this.ctx = new AudioContext({ latencyHint: 'interactive' })
      } catch (error) {
        throw new AudioCaptureError('unsupported', 'Could not start Web Audio in this browser.', {
          cause: error,
        })
      }
      this.analyser = null
    }

    const ctx = this.ctx
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume()
      } catch {
        // Checked below and reported with a helpful message.
      }
    }
    if (ctx.state !== 'running') {
      throw new AudioCaptureError(
        'audio-context',
        'The browser blocked audio processing. Click the capture button again to allow audio.',
      )
    }

    if (!this.analyser) {
      const analyser = ctx.createAnalyser()
      analyser.fftSize = AUDIO_FFT_SIZE
      analyser.smoothingTimeConstant = 0.72
      analyser.minDecibels = -88
      analyser.maxDecibels = -22

      // A silent sink keeps the analyser pulled without playing captured audio back.
      const sink = ctx.createGain()
      sink.gain.value = 0
      analyser.connect(sink)
      sink.connect(ctx.destination)

      this.analyser = analyser
      this.freqBytes = new Uint8Array(analyser.frequencyBinCount)
      this.timeBytes = new Float32Array(analyser.fftSize)
    }
    return ctx
  }

  private async suspendIfIdle(): Promise<void> {
    if (this.activeCapture || !this.ctx || this.ctx.state !== 'running') return
    try {
      await this.ctx.suspend()
    } catch {
      // Non-fatal: the context will be reused or closed later.
    }
  }

  private async attach(stream: MediaStream, capture: ActiveCapture): Promise<void> {
    const ctx = await this.ensureContext()
    if (!this.analyser) {
      throw new AudioCaptureError('unknown', 'Audio analyser is not available.')
    }

    this.detachCurrent()

    let source: MediaStreamAudioSourceNode
    try {
      source = ctx.createMediaStreamSource(stream)
      source.connect(this.analyser)
    } catch (error) {
      throw new AudioCaptureError('unknown', 'Could not connect the captured audio to the analyser.', {
        cause: error,
      })
    }

    this.sourceNode = source
    this.stream = stream
    this.activeCapture = capture

    const audioTrack = stream.getAudioTracks()[0]
    if (audioTrack) {
      audioTrack.addEventListener(
        'ended',
        () => {
          if (this.stream !== stream) return
          this.stop()
          this.onEnded?.()
        },
        { once: true },
      )
    }

    this.analyzer.reset()
    this.analyzer.frame.active = true
    if (this.rafId) cancelAnimationFrame(this.rafId)
    this.rafId = requestAnimationFrame(this.loopBound)
  }

  private detachCurrent(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId)
      this.rafId = 0
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect()
      } catch {
        // Already disconnected.
      }
      this.sourceNode = null
    }
    if (this.stream) {
      const stream = this.stream
      this.stream = null
      stream.getTracks().forEach((track) => {
        try {
          track.stop()
        } catch {
          // Ignore tracks that already ended.
        }
      })
    }
    this.activeCapture = null
    this.analyzer.reset()
  }

  private tick(now: number): void {
    this.rafId = 0
    if (!this.analyser || !this.ctx || !this.stream) return

    this.analyser.getByteFrequencyData(this.freqBytes)
    this.analyser.getFloatTimeDomainData(this.timeBytes)
    this.analyzer.process(this.freqBytes, this.timeBytes, this.ctx.sampleRate, now)

    this.rafId = requestAnimationFrame(this.loopBound)
  }

  private mapMediaError(error: unknown, kind: AudioCaptureKind): AudioCaptureError {
    if (error instanceof AudioCaptureError) return error
    const name = error instanceof DOMException || error instanceof Error ? error.name : ''

    switch (name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return kind === 'system'
          ? new AudioCaptureError(
              'cancelled',
              'Screen and audio sharing was cancelled or blocked. Start again and choose a screen or tab with audio sharing enabled.',
              { cause: error },
            )
          : new AudioCaptureError(
              'permission-denied',
              'Microphone access was denied. Allow microphone permission in your browser and try again.',
              { cause: error },
            )
      case 'AbortError':
        return new AudioCaptureError('cancelled', 'Audio capture was cancelled.', { cause: error })
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return new AudioCaptureError(
          'not-found',
          kind === 'input'
            ? 'That audio input is no longer available. Pick another input and try again.'
            : 'No capturable audio source was found.',
          { cause: error },
        )
      case 'OverconstrainedError':
        return new AudioCaptureError(
          'not-found',
          'That audio input is no longer available. Pick another input and try again.',
          { cause: error },
        )
      case 'NotReadableError':
      case 'TrackStartError':
        return new AudioCaptureError(
          'device-busy',
          kind === 'input'
            ? 'The selected audio input is already in use by another application.'
            : 'The selected source could not be captured right now.',
          { cause: error },
        )
      case 'SecurityError':
        return new AudioCaptureError(
          'insecure-context',
          'Audio capture is blocked in this context. Open the app at localhost or over HTTPS.',
          { cause: error },
        )
      default:
        return new AudioCaptureError(
          'unknown',
          'Could not start audio capture. Please try again.',
          { cause: error },
        )
    }
  }
}
