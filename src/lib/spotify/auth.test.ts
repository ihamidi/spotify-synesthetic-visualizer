import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildAuthorizeUrl,
  beginAuthorization,
  completeAuthorization,
  describeAuthError,
  isTokenExpiring,
  toStoredAuth,
} from './auth'
import type { SpotifyConfig, StoredAuth } from './types'

class MemoryStorage implements Storage {
  private readonly map = new Map<string, string>()

  get length(): number {
    return this.map.size
  }

  clear(): void {
    this.map.clear()
  }

  getItem(key: string): string | null {
    return this.map.get(key) ?? null
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null
  }

  removeItem(key: string): void {
    this.map.delete(key)
  }

  setItem(key: string, value: string): void {
    this.map.set(key, String(value))
  }
}

const config: SpotifyConfig = {
  clientId: 'test-client-id',
  redirectUri: 'http://127.0.0.1:5173/callback',
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('buildAuthorizeUrl', () => {
  it('builds a PKCE authorize URL without any client secret', () => {
    const url = new URL(
      buildAuthorizeUrl({
        clientId: 'abc123',
        redirectUri: 'http://127.0.0.1:5173/callback',
        state: 'state-xyz',
        codeChallenge: 'challenge-xyz',
      }),
    )

    expect(url.origin + url.pathname).toBe('https://accounts.spotify.com/authorize')
    expect(url.searchParams.get('client_id')).toBe('abc123')
    expect(url.searchParams.get('response_type')).toBe('code')
    expect(url.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:5173/callback')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('code_challenge')).toBe('challenge-xyz')
    expect(url.searchParams.get('state')).toBe('state-xyz')
    expect(url.searchParams.get('scope')).toBe('user-read-playback-state user-read-currently-playing')
    expect(url.searchParams.has('client_secret')).toBe(false)
  })
})

describe('token helpers', () => {
  it('computes expiry from expires_in and keeps the old refresh token when none is returned', () => {
    const auth = toStoredAuth(
      { access_token: 'new-access', expires_in: 3600, token_type: 'Bearer', scope: 'a b' },
      'old-refresh',
      1_000_000,
    )
    expect(auth).toEqual({
      accessToken: 'new-access',
      refreshToken: 'old-refresh',
      expiresAt: 1_000_000 + 3_600_000,
      scope: 'a b',
      tokenType: 'Bearer',
    })
  })

  it('stores a rotated refresh token', () => {
    const auth = toStoredAuth({ access_token: 'a', refresh_token: 'rotated' }, 'old')
    expect(auth.refreshToken).toBe('rotated')
  })

  it('rejects payloads without an access token', () => {
    expect(() => toStoredAuth({})).toThrow(/unexpected token response/i)
  })

  it('detects tokens that are about to expire', () => {
    const auth = { ...toStoredAuth({ access_token: 'a', expires_in: 100 }, null, 0) }
    expect(isTokenExpiring(auth, 60_000, 1000)).toBe(false)
    expect(isTokenExpiring(auth, 60_000, 50_000)).toBe(true)
    expect(isTokenExpiring(auth, 60_000, 100_000)).toBe(true)
  })
})

describe('OAuth callback flow', () => {
  it('exchanges the authorization code with the PKCE verifier and stores the session', async () => {
    const session = new MemoryStorage()
    const local = new MemoryStorage()
    vi.stubGlobal('sessionStorage', session)
    vi.stubGlobal('localStorage', local)

    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          access_token: 'access-1',
          token_type: 'Bearer',
          scope: 'user-read-playback-state user-read-currently-playing',
          expires_in: 3600,
          refresh_token: 'refresh-1',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    const authorizeUrl = new URL(await beginAuthorization(config))
    const state = authorizeUrl.searchParams.get('state')
    const challenge = authorizeUrl.searchParams.get('code_challenge')
    expect(state).toBeTruthy()
    expect(challenge).toMatch(/^[A-Za-z0-9\-_]{43}$/)
    expect(session.length).toBe(1)

    const auth = await completeAuthorization(`?code=auth-code-123&state=${state ?? ''}`, config)
    expect(auth.accessToken).toBe('access-1')
    expect(auth.refreshToken).toBe('refresh-1')
    expect(local.getItem('ssv.spotify.auth.v1')).toContain('access-1')
    expect(session.length).toBe(0)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://accounts.spotify.com/api/token')
    expect(init.method).toBe('POST')
    const body = init.body as URLSearchParams
    expect(body.get('grant_type')).toBe('authorization_code')
    expect(body.get('code')).toBe('auth-code-123')
    expect(body.get('redirect_uri')).toBe(config.redirectUri)
    expect(body.get('client_id')).toBe(config.clientId)
    expect(body.get('code_verifier')).toMatch(/^[A-Za-z0-9\-_]{64}$/)
    expect(body.has('client_secret')).toBe(false)
  })

  it('reports a denied authorization without calling the token endpoint', async () => {
    vi.stubGlobal('sessionStorage', new MemoryStorage())
    vi.stubGlobal('localStorage', new MemoryStorage())
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(completeAuthorization('?error=access_denied', config)).rejects.toMatchObject({
      name: 'SpotifyAuthError',
      code: 'access_denied',
    })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(describeAuthError('access_denied')).toMatch(/denied/i)
  })

  it('rejects callbacks whose state does not match the pending request', async () => {
    vi.stubGlobal('sessionStorage', new MemoryStorage())
    vi.stubGlobal('localStorage', new MemoryStorage())
    vi.stubGlobal('crypto', globalThis.crypto)

    await beginAuthorization(config)
    await expect(completeAuthorization('?code=abc&state=wrong-state', config)).rejects.toMatchObject({
      name: 'SpotifyAuthError',
      code: 'invalid_state',
    })
  })

  it('surfaces token endpoint errors with the OAuth error code', async () => {
    const session = new MemoryStorage()
    vi.stubGlobal('sessionStorage', session)
    vi.stubGlobal('localStorage', new MemoryStorage())
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid authorization code' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    )

    const authorizeUrl = new URL(await beginAuthorization(config))
    const state = authorizeUrl.searchParams.get('state') ?? ''
    await expect(completeAuthorization(`?code=bad&state=${state}`, config)).rejects.toMatchObject({
      name: 'SpotifyAuthError',
      code: 'invalid_grant',
    })
    expect(session.length).toBe(0)
  })
})

describe('isTokenExpiring type guard', () => {
  it('accepts a valid stored auth shape', () => {
    const auth: StoredAuth = {
      accessToken: 'x',
      refreshToken: 'y',
      expiresAt: Date.now() + 120_000,
      scope: '',
      tokenType: 'Bearer',
    }
    expect(isTokenExpiring(auth)).toBe(false)
  })
})
