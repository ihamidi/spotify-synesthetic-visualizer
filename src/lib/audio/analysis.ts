/**
 * Real-time spectral analysis for the visualizer.
 *
 * The analyser consumes the byte frequency spectrum and float time-domain
 * samples produced by a Web Audio AnalyserNode and derives:
 *  - bass / midrange / treble band levels (0..1)
 *  - overall RMS energy (0..1)
 *  - a 64-band log-spaced, smoothed frequency spectrum (30 Hz – 16 kHz)
 *  - spectral flux based transient ("peak") and beat detection envelopes
 *
 * The maths lives in `SpectralAnalyzer`, which is independent of the DOM so it
 * can be unit-tested with synthetic spectra.
 */

export const SPECTRUM_BANDS = 64
export const SPECTRUM_MIN_HZ = 30
export const SPECTRUM_MAX_HZ = 16_000
export const AUDIO_FFT_SIZE = 2048

export const BASS_RANGE_HZ: readonly [number, number] = [20, 250]
export const MID_RANGE_HZ: readonly [number, number] = [250, 2000]
export const TREBLE_RANGE_HZ: readonly [number, number] = [2000, 14_000]

const NOISE_FLOOR = 0.05
const WARMUP_FRAMES = 8
const BEAT_REFRACTORY_MS = 160

type BinRange = readonly [number, number]

export interface AudioFrame {
  /** True while an audio source is being analysed. */
  active: boolean
  /** 0..1 band levels. */
  bass: number
  mid: number
  treble: number
  /** 0..1 overall loudness derived from time-domain RMS. */
  energy: number
  /** 0..1 transient envelope (follows spectral flux, decays quickly). */
  peak: number
  /** 1 on the frame a beat was detected, otherwise 0. */
  beat: number
  /** 0..1 envelope that jumps to 1 on a beat and decays smoothly. */
  beatPulse: number
  /** Number of beats detected since the last reset. */
  beatCount: number
  /** 64 smoothed log-spaced spectrum bands, each 0..1. */
  spectrum: Float32Array
  /** Raw analyser frequency bytes (0..255) from the latest frame; read-only. */
  bins: Uint8Array
}

export function createAudioFrame(): AudioFrame {
  return {
    active: false,
    bass: 0,
    mid: 0,
    treble: 0,
    energy: 0,
    peak: 0,
    beat: 0,
    beatPulse: 0,
    beatCount: 0,
    spectrum: new Float32Array(SPECTRUM_BANDS),
    bins: new Uint8Array(AUDIO_FFT_SIZE / 2),
  }
}

/** A shared all-zero frame used while no audio is being captured. Never mutate it. */
export const SILENT_AUDIO_FRAME: AudioFrame = createAudioFrame()

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/** Exponential smoothing with separate attack/release time constants (seconds). */
function approach(
  current: number,
  target: number,
  dt: number,
  attackTau: number,
  releaseTau: number,
): number {
  const tau = target > current ? attackTau : releaseTau
  const alpha = 1 - Math.exp(-dt / tau)
  return current + (target - current) * alpha
}

function shape(normalised: number): number {
  return clamp((normalised - NOISE_FLOOR) / (1 - NOISE_FLOOR), 0, 1)
}

// Low frequencies carry more perceptual weight in a kick/snare transient.
const BAND_WEIGHTS: Float32Array = (() => {
  const weights = new Float32Array(SPECTRUM_BANDS)
  for (let index = 0; index < SPECTRUM_BANDS; index += 1) {
    weights[index] = index < 12 ? 1.4 : index < 36 ? 1 : 0.75
  }
  return weights
})()
const BAND_WEIGHT_SUM = BAND_WEIGHTS.reduce((sum, weight) => sum + weight, 0)

export class SpectralAnalyzer {
  readonly frame: AudioFrame = createAudioFrame()

  private readonly rawBands = new Float32Array(SPECTRUM_BANDS)
  private readonly prevRawBands = new Float32Array(SPECTRUM_BANDS)

  private bandBins: BinRange[] = []
  private bassBins: BinRange = [1, 2]
  private midBins: BinRange = [1, 2]
  private trebleBins: BinRange = [1, 2]
  private configuredSampleRate = 0
  private configuredBinCount = 0

  private framesSeen = 0
  private fluxAverage = 0.02
  private lastBeatAt = Number.NEGATIVE_INFINITY
  private lastProcessedAt: number | null = null

  /** Build bin ranges for the given AudioContext sample rate and FFT half-size. */
  configure(sampleRate: number, binCount: number): void {
    if (!(sampleRate > 0) || binCount < 2) {
      throw new RangeError('SpectralAnalyzer requires a positive sample rate and at least two bins.')
    }
    if (sampleRate === this.configuredSampleRate && binCount === this.configuredBinCount) return

    this.configuredSampleRate = sampleRate
    this.configuredBinCount = binCount
    const binHz = sampleRate / (binCount * 2)
    const ratio = Math.pow(SPECTRUM_MAX_HZ / SPECTRUM_MIN_HZ, 1 / SPECTRUM_BANDS)

    this.bandBins = Array.from({ length: SPECTRUM_BANDS }, (_, index) => {
      const lowHz = SPECTRUM_MIN_HZ * Math.pow(ratio, index)
      const highHz = lowHz * ratio
      return this.rangeForHz(lowHz, highHz, binHz, binCount)
    })
    this.bassBins = this.rangeForHz(BASS_RANGE_HZ[0], BASS_RANGE_HZ[1], binHz, binCount)
    this.midBins = this.rangeForHz(MID_RANGE_HZ[0], MID_RANGE_HZ[1], binHz, binCount)
    this.trebleBins = this.rangeForHz(TREBLE_RANGE_HZ[0], TREBLE_RANGE_HZ[1], binHz, binCount)
  }

  private rangeForHz(lowHz: number, highHz: number, binHz: number, binCount: number): BinRange {
    const low = clamp(Math.floor(lowHz / binHz), 1, binCount - 1)
    const high = clamp(Math.ceil(highHz / binHz), low + 1, binCount)
    return [low, high]
  }

  private averageBand(bytes: Uint8Array, range: BinRange): number {
    const last = Math.min(range[1], bytes.length)
    const first = Math.min(range[0], Math.max(0, last - 1))
    let sum = 0
    for (let index = first; index < last; index += 1) {
      sum += bytes[index]
    }
    const count = Math.max(1, last - first)
    return sum / count / 255
  }

  /**
   * Analyse one frame of analyser data.
   * @param frequencyBytes getByteFrequencyData output (0..255, length = fftSize / 2)
   * @param timeDomain getFloatTimeDomainData output (-1..1) for RMS energy, or null
   * @param sampleRate AudioContext.sampleRate
   * @param nowMs Monotonic timestamp in milliseconds (rAF timestamp)
   */
  process(
    frequencyBytes: Uint8Array,
    timeDomain: Float32Array | null,
    sampleRate: number,
    nowMs: number,
  ): AudioFrame {
    const binCount = frequencyBytes.length
    this.configure(sampleRate, binCount)
    const frame = this.frame
    frame.active = true

    if (frame.bins.length !== binCount) frame.bins = new Uint8Array(binCount)
    frame.bins.set(frequencyBytes)

    const dt =
      this.lastProcessedAt === null
        ? 1 / 60
        : clamp((nowMs - this.lastProcessedAt) / 1000, 0.001, 0.1)
    this.lastProcessedAt = nowMs

    // 1. Log-spaced 64-band spectrum (raw values feed flux; smoothed values drive visuals).
    const raw = this.rawBands
    for (let band = 0; band < SPECTRUM_BANDS; band += 1) {
      const value = shape(this.averageBand(frequencyBytes, this.bandBins[band]))
      raw[band] = value
      frame.spectrum[band] = approach(frame.spectrum[band], value, dt, 0.03, 0.14)
    }

    // 2. Bass / midrange / treble levels with a gentle balance tilt.
    const bassTarget = clamp(shape(this.averageBand(frequencyBytes, this.bassBins)) * 1.08, 0, 1)
    const midTarget = clamp(shape(this.averageBand(frequencyBytes, this.midBins)) * 1.22, 0, 1)
    const trebleTarget = clamp(shape(this.averageBand(frequencyBytes, this.trebleBins)) * 1.35, 0, 1)
    frame.bass = approach(frame.bass, bassTarget, dt, 0.025, 0.14)
    frame.mid = approach(frame.mid, midTarget, dt, 0.025, 0.14)
    frame.treble = approach(frame.treble, trebleTarget, dt, 0.025, 0.12)

    // 3. Overall energy from time-domain RMS.
    let energyTarget: number
    if (timeDomain && timeDomain.length > 0) {
      let sumSquares = 0
      for (let index = 0; index < timeDomain.length; index += 1) {
        const sample = timeDomain[index]
        sumSquares += sample * sample
      }
      const rms = Math.sqrt(sumSquares / timeDomain.length)
      energyTarget = clamp((rms - 0.004) * 3.2, 0, 1)
    } else {
      energyTarget = clamp(frame.bass * 0.45 + frame.mid * 0.4 + frame.treble * 0.15, 0, 1)
    }
    frame.energy = approach(frame.energy, energyTarget, dt, 0.03, 0.18)

    // 4. Spectral flux → transients and beat pulses.
    let flux = 0
    if (this.framesSeen > 0) {
      let weighted = 0
      for (let band = 0; band < SPECTRUM_BANDS; band += 1) {
        const diff = raw[band] - this.prevRawBands[band]
        if (diff > 0) weighted += diff * BAND_WEIGHTS[band]
      }
      flux = weighted / BAND_WEIGHT_SUM
    }
    this.prevRawBands.set(raw)

    const warmingUp = this.framesSeen < WARMUP_FRAMES
    const averageAlpha = warmingUp ? 0.2 : 1 - Math.exp(-dt / 0.5)
    let isBeat = false
    if (!warmingUp) {
      const threshold = this.fluxAverage * 1.55 + 0.012
      if (flux > threshold && frame.energy > 0.05 && nowMs - this.lastBeatAt >= BEAT_REFRACTORY_MS) {
        isBeat = true
      }
    }
    this.fluxAverage += (flux - this.fluxAverage) * averageAlpha

    if (isBeat) {
      this.lastBeatAt = nowMs
      frame.beatCount += 1
      frame.beatPulse = 1
    } else {
      frame.beatPulse *= Math.exp(-dt / 0.18)
      if (frame.beatPulse < 0.0005) frame.beatPulse = 0
    }
    frame.beat = isBeat ? 1 : 0

    const transientTarget = clamp(flux * 4.5, 0, 1)
    const decayedPeak = frame.peak * Math.exp(-dt / 0.12)
    frame.peak = clamp(
      isBeat ? Math.max(transientTarget, 0.55, decayedPeak) : Math.max(transientTarget, decayedPeak),
      0,
      1,
    )

    this.framesSeen += 1
    return frame
  }

  /** Clear all analysis state (call when capture stops or the source changes). */
  reset(): void {
    const frame = this.frame
    frame.active = false
    frame.bass = 0
    frame.mid = 0
    frame.treble = 0
    frame.energy = 0
    frame.peak = 0
    frame.beat = 0
    frame.beatPulse = 0
    frame.beatCount = 0
    frame.spectrum.fill(0)
    frame.bins.fill(0)

    this.rawBands.fill(0)
    this.prevRawBands.fill(0)
    this.framesSeen = 0
    this.fluxAverage = 0.02
    this.lastBeatAt = Number.NEGATIVE_INFINITY
    this.lastProcessedAt = null
  }
}
