import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  AudioCaptureError,
  AudioEngine,
  isInputCaptureSupported,
  isSystemAudioSupported,
  listAudioInputDevices,
} from '../lib/audio/AudioEngine'
import type { ActiveCapture, AudioInputDevice } from '../lib/audio/AudioEngine'
import { AudioCaptureContext } from './audio-context'
import type { AudioCaptureContextValue, AudioStatus } from './audio-context'

function describeAudioError(error: unknown): string {
  if (error instanceof AudioCaptureError) return error.message
  if (error instanceof Error && error.message) return error.message
  return 'Could not start audio capture. Please try again.'
}

export function AudioCaptureProvider({ children }: { children: ReactNode }) {
  const [engine] = useState(() => new AudioEngine())
  const [status, setStatus] = useState<AudioStatus>('idle')
  const [activeCapture, setActiveCapture] = useState<ActiveCapture | null>(null)
  const [devices, setDevices] = useState<AudioInputDevice[]>([])
  const [error, setError] = useState<string | null>(null)
  const [systemSupported] = useState(() => isSystemAudioSupported())
  const [inputSupported] = useState(() => isInputCaptureSupported())

  const refreshDevices = useCallback(async () => {
    const next = await listAudioInputDevices()
    setDevices(next)
  }, [])

  useEffect(() => {
    engine.setEndedHandler(() => {
      setActiveCapture(null)
      setStatus('idle')
    })
    return () => {
      engine.setEndedHandler(null)
      engine.dispose()
    }
  }, [engine])

  useEffect(() => {
    let cancelled = false
    void listAudioInputDevices().then((next) => {
      if (!cancelled) setDevices(next)
    })
    const mediaDevices = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices
    if (!mediaDevices?.addEventListener) {
      return () => {
        cancelled = true
      }
    }
    const handleDeviceChange = () => {
      void refreshDevices()
    }
    mediaDevices.addEventListener('devicechange', handleDeviceChange)
    return () => {
      cancelled = true
      mediaDevices.removeEventListener('devicechange', handleDeviceChange)
    }
  }, [refreshDevices])

  const startSystemAudio = useCallback(async () => {
    setError(null)
    setStatus('requesting')
    try {
      const capture = await engine.startSystemAudio()
      setActiveCapture(capture)
      setStatus('live')
      void refreshDevices()
    } catch (startError) {
      const stillActive = engine.capture
      if (stillActive) {
        setActiveCapture(stillActive)
        setStatus('live')
      } else {
        setActiveCapture(null)
        setStatus('error')
      }
      setError(describeAudioError(startError))
    }
  }, [engine, refreshDevices])

  const startInput = useCallback(
    async (deviceId: string) => {
      setError(null)
      setStatus('requesting')
      try {
        const capture = await engine.startInput(deviceId)
        setActiveCapture(capture)
        setStatus('live')
        void refreshDevices()
      } catch (startError) {
        const stillActive = engine.capture
        if (stillActive) {
          setActiveCapture(stillActive)
          setStatus('live')
        } else {
          setActiveCapture(null)
          setStatus('error')
        }
        setError(describeAudioError(startError))
      }
    },
    [engine, refreshDevices],
  )

  const stop = useCallback(() => {
    engine.stop()
    setActiveCapture(null)
    setStatus('idle')
    setError(null)
  }, [engine])

  const clearError = useCallback(() => {
    setError(null)
    setStatus((previous) => (previous === 'error' ? 'idle' : previous))
  }, [])

  const getFrame = useCallback(() => engine.frame, [engine])

  const value = useMemo<AudioCaptureContextValue>(
    () => ({
      status,
      activeCapture,
      devices,
      error,
      systemSupported,
      inputSupported,
      startSystemAudio,
      startInput,
      stop,
      refreshDevices,
      clearError,
      getFrame,
    }),
    [
      status,
      activeCapture,
      devices,
      error,
      systemSupported,
      inputSupported,
      startSystemAudio,
      startInput,
      stop,
      refreshDevices,
      clearError,
      getFrame,
    ],
  )

  return <AudioCaptureContext.Provider value={value}>{children}</AudioCaptureContext.Provider>
}
