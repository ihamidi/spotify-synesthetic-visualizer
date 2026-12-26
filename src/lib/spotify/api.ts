import type { NowPlaying } from './types'

export const CURRENTLY_PLAYING_URL = 'https://api.spotify.com/v1/me/player/currently-playing'

export type SpotifyApiErrorKind =
  | 'unauthorized'
  | 'forbidden'
  | 'rate_limited'
  | 'network'
  | 'http'
  | 'invalid_response'

export class SpotifyApiError extends Error {
  readonly kind: SpotifyApiErrorKind
  readonly status: number | null
  readonly retryAfterMs: number | null

  constructor(
    message: string,
    kind: SpotifyApiErrorKind,
    options: { status?: number; retryAfterMs?: number; cause?: unknown } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause })
    this.name = 'SpotifyApiError'
    this.kind = kind
    this.status = options.status ?? null
    this.retryAfterMs = options.retryAfterMs ?? null
  }
}

export interface SpotifyImage {
  url?: string | null
  width?: number | null
  height?: number | null
}

export interface SpotifyPlaylistItem {
  type?: string
  id?: string | null
  uri?: string | null
  name?: string | null
  duration_ms?: number | null
  artists?: Array<{ name?: string | null }> | null
  album?: { name?: string | null; images?: SpotifyImage[] | null } | null
  show?: {
    name?: string | null
    publisher?: string | null
    images?: SpotifyImage[] | null
  } | null
  images?: SpotifyImage[] | null
  external_urls?: { spotify?: string | null } | null
}

export interface CurrentlyPlayingPayload {
  is_playing?: boolean
  progress_ms?: number | null
  currently_playing_type?: string
  item?: SpotifyPlaylistItem | null
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/**
 * Prefer the smallest image that is still at least 300px wide (crisp on
 * retina cards without downloading 640px art), falling back to the largest.
 */
export function pickArtwork(images: SpotifyImage[] | null | undefined): string | null {
  if (!images || images.length === 0) return null
  const valid = images.filter(
    (image): image is SpotifyImage & { url: string } =>
      typeof image?.url === 'string' && image.url.length > 0,
  )
  if (valid.length === 0) return null

  const sized = valid.filter(
    (image): image is SpotifyImage & { url: string; width: number } =>
      typeof image.width === 'number' && image.width > 0,
  )
  if (sized.length === 0) return valid[0].url

  const adequate = sized
    .filter((image) => image.width >= 300)
    .sort((a, b) => a.width - b.width)
  if (adequate.length > 0) return adequate[0].url

  return [...sized].sort((a, b) => b.width - a.width)[0].url
}

/** Pure parser for the /me/player/currently-playing payload (handles tracks and podcast episodes). */
export function parseCurrentlyPlaying(
  payload: CurrentlyPlayingPayload | null | undefined,
  now = Date.now(),
): NowPlaying | null {
  const item = payload?.item
  if (!item) return null

  const isEpisode = item.type === 'episode' || Boolean(item.show && !item.album)
  const trackName = item.name?.trim() || (isEpisode ? 'Unknown episode' : 'Unknown track')

  let artists: string[]
  if (isEpisode) {
    const publisher = item.show?.publisher?.trim()
    artists = [publisher || 'Podcast']
  } else {
    const names = (item.artists ?? [])
      .map((artist) => artist?.name?.trim() ?? '')
      .filter((name) => name.length > 0)
    artists = names.length > 0 ? names : ['Unknown artist']
  }

  const albumName =
    item.album?.name?.trim() || (isEpisode ? item.show?.name?.trim() || 'Podcast' : 'Unknown album')
  const albumArtUrl = pickArtwork(item.album?.images ?? item.show?.images ?? item.images)
  const durationMs = Math.max(0, typeof item.duration_ms === 'number' ? item.duration_ms : 0)
  const rawProgress = typeof payload?.progress_ms === 'number' ? payload.progress_ms : 0
  const progressMs = clamp(rawProgress, 0, durationMs > 0 ? durationMs : Number.MAX_SAFE_INTEGER)

  return {
    isPlaying: Boolean(payload?.is_playing),
    trackId: item.id ?? item.uri ?? null,
    trackName,
    artists,
    albumName,
    albumArtUrl,
    durationMs,
    progressMs,
    fetchedAt: now,
    trackUrl: item.external_urls?.spotify ?? null,
    isEpisode,
  }
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException || error instanceof Error) &&
    error.name === 'AbortError'
  )
}

/**
 * Fetch the user's currently playing item. Returns null when Spotify reports
 * nothing active (HTTP 204). Throws SpotifyApiError for HTTP/network failures.
 */
export async function fetchCurrentlyPlaying(
  accessToken: string,
  signal?: AbortSignal,
): Promise<NowPlaying | null> {
  let response: Response
  try {
    response = await fetch(CURRENTLY_PLAYING_URL, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
      signal,
    })
  } catch (error) {
    if (isAbortError(error)) throw error
    throw new SpotifyApiError('Could not reach Spotify. Check your internet connection.', 'network', {
      cause: error,
    })
  }

  if (response.status === 204 || response.status === 202) return null
  if (response.status === 401) {
    throw new SpotifyApiError('Spotify session needs to be refreshed.', 'unauthorized', { status: 401 })
  }
  if (response.status === 403) {
    throw new SpotifyApiError(
      'Spotify refused this request. Reconnect and make sure your account can use the Web API.',
      'forbidden',
      { status: 403 },
    )
  }
  if (response.status === 429) {
    const retryAfterSeconds = Number.parseInt(response.headers.get('Retry-After') ?? '', 10)
    const retryAfterMs = Number.isFinite(retryAfterSeconds)
      ? clamp(retryAfterSeconds, 1, 60) * 1000
      : 5000
    throw new SpotifyApiError('Spotify is rate limiting requests. Retrying shortly…', 'rate_limited', {
      status: 429,
      retryAfterMs,
    })
  }
  if (!response.ok) {
    let detail = ''
    try {
      const body = (await response.json()) as { error?: { message?: string } }
      detail = body?.error?.message ?? ''
    } catch {
      // Body was not JSON; fall back to the generic message.
    }
    throw new SpotifyApiError(
      detail ? `Spotify error (${response.status}): ${detail}` : `Spotify request failed (${response.status}).`,
      'http',
      { status: response.status },
    )
  }

  try {
    const payload = (await response.json()) as CurrentlyPlayingPayload
    return parseCurrentlyPlaying(payload)
  } catch (error) {
    throw new SpotifyApiError('Spotify returned a response we could not read.', 'invalid_response', {
      cause: error,
    })
  }
}
