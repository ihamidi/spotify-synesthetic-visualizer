import { createContext, useContext } from 'react'
import type { NowPlaying, PlaybackState } from '../lib/spotify/types'

export type SpotifyStatus = 'unconfigured' | 'disconnected' | 'connecting' | 'connected'

export interface SpotifyContextValue {
  configured: boolean
  status: SpotifyStatus
  nowPlaying: NowPlaying | null
  playback: PlaybackState
  error: string | null
  redirectUri: string | null
  connect: () => void
  disconnect: () => void
  refreshNow: () => void
  clearError: () => void
}

export const SpotifyContext = createContext<SpotifyContextValue | null>(null)

export function useSpotify(): SpotifyContextValue {
  const value = useContext(SpotifyContext)
  if (!value) {
    throw new Error('useSpotify must be used inside <SpotifyProvider>')
  }
  return value
}
