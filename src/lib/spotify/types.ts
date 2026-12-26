/** Scopes required to read playback state and the currently playing item. */
export const SPOTIFY_SCOPES = [
  'user-read-playback-state',
  'user-read-currently-playing',
] as const

export interface SpotifyConfig {
  clientId: string
  redirectUri: string
}

export interface StoredAuth {
  accessToken: string
  refreshToken: string | null
  /** Unix epoch milliseconds when the access token expires. */
  expiresAt: number
  scope: string
  tokenType: string
}

/** Normalised "currently playing" snapshot shown in the UI and used for palettes. */
export interface NowPlaying {
  isPlaying: boolean
  trackId: string | null
  trackName: string
  artists: string[]
  albumName: string
  albumArtUrl: string | null
  durationMs: number
  progressMs: number
  /** Wall-clock time (ms) when this snapshot was fetched. */
  fetchedAt: number
  trackUrl: string | null
  isEpisode: boolean
}

export type PlaybackState = 'idle' | 'playing' | 'paused'
