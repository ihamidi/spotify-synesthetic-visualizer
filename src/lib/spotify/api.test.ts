import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  fetchCurrentlyPlaying,
  parseCurrentlyPlaying,
  pickArtwork,
  SpotifyApiError,
  type CurrentlyPlayingPayload,
} from './api'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const trackPayload: CurrentlyPlayingPayload = {
  is_playing: true,
  progress_ms: 61_000,
  currently_playing_type: 'track',
  item: {
    type: 'track',
    id: 'track-1',
    name: 'Midnight City',
    duration_ms: 243_000,
    artists: [{ name: 'M83' }],
    album: {
      name: "Hurry Up, We're Dreaming",
      images: [
        { url: 'https://i.scdn.co/image/large', width: 640, height: 640 },
        { url: 'https://i.scdn.co/image/medium', width: 300, height: 300 },
        { url: 'https://i.scdn.co/image/small', width: 64, height: 64 },
      ],
    },
    external_urls: { spotify: 'https://open.spotify.com/track/track-1' },
  },
}

describe('pickArtwork', () => {
  it('picks the smallest image at least 300px wide', () => {
    expect(pickArtwork(trackPayload.item?.album?.images)).toBe('https://i.scdn.co/image/medium')
  })

  it('falls back to the largest image when everything is small', () => {
    expect(
      pickArtwork([
        { url: 'https://img/small', width: 64 },
        { url: 'https://img/medium', width: 200 },
      ]),
    ).toBe('https://img/medium')
  })

  it('returns null for missing or invalid images', () => {
    expect(pickArtwork(null)).toBeNull()
    expect(pickArtwork([])).toBeNull()
    expect(pickArtwork([{ url: '' }])).toBeNull()
  })
})

describe('parseCurrentlyPlaying', () => {
  it('normalises a playing track', () => {
    const now = 123_456
    const result = parseCurrentlyPlaying(trackPayload, now)
    expect(result).toEqual({
      isPlaying: true,
      trackId: 'track-1',
      trackName: 'Midnight City',
      artists: ['M83'],
      albumName: "Hurry Up, We're Dreaming",
      albumArtUrl: 'https://i.scdn.co/image/medium',
      durationMs: 243_000,
      progressMs: 61_000,
      fetchedAt: now,
      trackUrl: 'https://open.spotify.com/track/track-1',
      isEpisode: false,
    })
  })

  it('returns null when nothing is playing', () => {
    expect(parseCurrentlyPlaying({ item: null, is_playing: false })).toBeNull()
    expect(parseCurrentlyPlaying(null)).toBeNull()
  })

  it('handles paused playback and clamps progress to the duration', () => {
    const result = parseCurrentlyPlaying({
      is_playing: false,
      progress_ms: 999_999,
      item: { ...trackPayload.item, duration_ms: 100_000 },
    })
    expect(result?.isPlaying).toBe(false)
    expect(result?.progressMs).toBe(100_000)
  })

  it('maps podcast episodes using show metadata', () => {
    const result = parseCurrentlyPlaying({
      is_playing: true,
      progress_ms: 5_000,
      item: {
        type: 'episode',
        id: 'episode-1',
        name: 'Episode 42',
        duration_ms: 3_600_000,
        show: {
          name: 'The Show',
          publisher: 'The Publisher',
          images: [{ url: 'https://i.scdn.co/image/show', width: 640 }],
        },
      },
    })
    expect(result).toMatchObject({
      trackName: 'Episode 42',
      artists: ['The Publisher'],
      albumName: 'The Show',
      albumArtUrl: 'https://i.scdn.co/image/show',
      isEpisode: true,
    })
  })

  it('fills sensible fallbacks for missing metadata', () => {
    const result = parseCurrentlyPlaying({ is_playing: false, item: { type: 'track' } })
    expect(result).toMatchObject({
      trackName: 'Unknown track',
      artists: ['Unknown artist'],
      albumName: 'Unknown album',
      albumArtUrl: null,
      durationMs: 0,
      progressMs: 0,
      trackId: null,
    })
  })
})

describe('fetchCurrentlyPlaying', () => {
  it('returns null for HTTP 204 (nothing active)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })))
    await expect(fetchCurrentlyPlaying('token')).resolves.toBeNull()
  })

  it('sends the bearer token and parses a 200 response', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify(trackPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const result = await fetchCurrentlyPlaying('my-token')
    expect(result?.trackName).toBe('Midnight City')
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer my-token')
  })

  it('marks 401 as unauthorized so callers can refresh the token', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 401 })))
    await expect(fetchCurrentlyPlaying('expired')).rejects.toMatchObject({
      name: 'SpotifyApiError',
      kind: 'unauthorized',
      status: 401,
    })
  })

  it('exposes Retry-After for 429 responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 429, headers: { 'Retry-After': '7' } })),
    )
    try {
      await fetchCurrentlyPlaying('token')
      expect.unreachable('expected fetchCurrentlyPlaying to throw')
    } catch (error) {
      expect(error).toBeInstanceOf(SpotifyApiError)
      expect((error as SpotifyApiError).kind).toBe('rate_limited')
      expect((error as SpotifyApiError).retryAfterMs).toBe(7000)
    }
  })

  it('wraps network failures in a friendly API error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    await expect(fetchCurrentlyPlaying('token')).rejects.toMatchObject({
      kind: 'network',
    })
  })
})
