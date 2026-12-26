import { createContext, useContext } from 'react'
import type { AudioFrame } from '../lib/audio/analysis'
import type { ActiveCapture, AudioInputDevice } from '../lib/audio/AudioEngine'

export type AudioStatus = 'idle' | 'requesting' | 'live' | 'error'

export interface AudioCaptureContextValue {
  status: AudioStatus
  activeCapture: ActiveCapture | null
  devices: AudioInputDevice[]
  error: string | null
  systemSupported: boolean
  inputSupported: boolean
  startSystemAudio: () => Promise<void>
  startInput: (deviceId: string) => Promise<void>
  stop: () => void
  refreshDevices: () => Promise<void>
  clearError: () => void
  getFrame: () => AudioFrame
}

export const AudioCaptureContext = createContext<AudioCaptureContextValue | null>(null)

export function useAudioCapture(): AudioCaptureContextValue {
  const value = useContext(AudioCaptureContext)
  if (!value) {
    throw new Error('useAudioCapture must be used inside <AudioCaptureProvider>')
  }
  return value
}
