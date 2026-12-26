import { createCodeChallenge, randomString } from './pkce'
import { SPOTIFY_SCOPES } from './types'
import type { SpotifyConfig, StoredAuth } from './types'

export const SPOTIFY_AUTHORIZE_ENDPOINT = 'https://accounts.spotify.com/authorize'
export const SPOTIFY_TOKEN_ENDPOINT = 'https://accounts.spotify.com/api/token'

const AUTH_STORAGE_KEY = 'ssv.spotify.auth.v1'
const PENDING_STORAGE_KEY = 'ssv.spotify.pending.v1'
const PENDING_MAX_AGE_MS = 10 * 60 * 1000

interface PendingAuthorization {
  verifier: string
  state: string
  redirectUri: string
  scopes: string[]
  createdAt: number
}

interface TokenResponse {
  access_token?: string
  token_type?: string
  scope?: string
  expires_in?: number
  refresh_token?: string
  error?: string
  error_description?: string
}

export class SpotifyAuthError extends Error {
  readonly code: string

  constructor(message: string, code = 'auth_error') {
    super(message)
    this.name = 'SpotifyAuthError'
    this.code = code
  }
}

/** Turn Spotify/OAuth error codes into copy that is safe and useful to show in the UI. */
export function describeAuthError(code: string): string {
  switch (code) {
    case 'access_denied':
      return 'Spotify access was denied. Approve the requested permissions to connect.'
    case 'invalid_state':
      return 'Spotify sign-in expired or was interrupted. Please try connecting again.'
    case 'missing_code':
      return 'Spotify did not return an authorization code. Please try connecting again.'
    case 'pending_expired':
      return 'Spotify sign-in took too long. Please try connecting again.'
    case 'invalid_grant':
      return 'Your Spotify session expired. Reconnect to continue.'
    case 'invalid_token_response':
      return 'Spotify returned an unexpected token response. Please try again.'
    default:
      return 'Spotify sign-in could not be completed. Please try again.'
  }
}

function getSessionStore(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

function getLocalStore(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function writePending(pending: PendingAuthorization): void {
  getSessionStore()?.setItem(PENDING_STORAGE_KEY, JSON.stringify(pending))
}

function readPending(): PendingAuthorization | null {
  const raw = getSessionStore()?.getItem(PENDING_STORAGE_KEY)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<PendingAuthorization>
    if (
      typeof parsed.verifier !== 'string' ||
      typeof parsed.state !== 'string' ||
      typeof parsed.redirectUri !== 'string' ||
      typeof parsed.createdAt !== 'number' ||
      !Array.isArray(parsed.scopes)
    ) {
      return null
    }
    return parsed as PendingAuthorization
  } catch {
    return null
  }
}

export function clearPendingAuthorization(): void {
  getSessionStore()?.removeItem(PENDING_STORAGE_KEY)
}

export function readStoredAuth(): StoredAuth | null {
  const raw = getLocalStore()?.getItem(AUTH_STORAGE_KEY)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<StoredAuth>
    if (
      typeof parsed.accessToken !== 'string' ||
      typeof parsed.expiresAt !== 'number' ||
      (parsed.refreshToken !== null && typeof parsed.refreshToken !== 'string')
    ) {
      return null
    }
    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken ?? null,
      expiresAt: parsed.expiresAt,
      scope: typeof parsed.scope === 'string' ? parsed.scope : '',
      tokenType: typeof parsed.tokenType === 'string' ? parsed.tokenType : 'Bearer',
    }
  } catch {
    return null
  }
}

export function writeStoredAuth(auth: StoredAuth): void {
  getLocalStore()?.setItem(AUTH_STORAGE_KEY, JSON.stringify(auth))
}

export function clearStoredAuth(): void {
  getLocalStore()?.removeItem(AUTH_STORAGE_KEY)
}

export function isTokenExpiring(auth: StoredAuth, skewMs = 60_000, now = Date.now()): boolean {
  return now >= auth.expiresAt - skewMs
}

export interface AuthorizeUrlParams {
  clientId: string
  redirectUri: string
  state: string
  codeChallenge: string
  scopes?: readonly string[]
}

/** Pure builder for the accounts.spotify.com/authorize URL (exported for tests). */
export function buildAuthorizeUrl(params: AuthorizeUrlParams): string {
  const url = new URL(SPOTIFY_AUTHORIZE_ENDPOINT)
  url.searchParams.set('client_id', params.clientId)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('redirect_uri', params.redirectUri)
  url.searchParams.set('code_challenge_method', 'S256')
  url.searchParams.set('code_challenge', params.codeChallenge)
  url.searchParams.set('state', params.state)
  url.searchParams.set('scope', (params.scopes ?? SPOTIFY_SCOPES).join(' '))
  return url.toString()
}

/**
 * Create PKCE material, persist the pending request for the callback, and
 * return the Spotify authorize URL to navigate to.
 */
export async function beginAuthorization(config: SpotifyConfig): Promise<string> {
  const verifier = randomString(64)
  const state = randomString(24)
  const codeChallenge = await createCodeChallenge(verifier)

  const pending: PendingAuthorization = {
    verifier,
    state,
    redirectUri: config.redirectUri,
    scopes: [...SPOTIFY_SCOPES],
    createdAt: Date.now(),
  }
  writePending(pending)

  return buildAuthorizeUrl({
    clientId: config.clientId,
    redirectUri: config.redirectUri,
    state,
    codeChallenge,
    scopes: pending.scopes,
  })
}

/** Convert a token endpoint payload into stored auth, keeping the old refresh token if none is rotated. */
export function toStoredAuth(
  payload: TokenResponse,
  previousRefreshToken: string | null = null,
  now = Date.now(),
): StoredAuth {
  if (!payload.access_token || typeof payload.access_token !== 'string') {
    throw new SpotifyAuthError(describeAuthError('invalid_token_response'), 'invalid_token_response')
  }
  const expiresIn = typeof payload.expires_in === 'number' && payload.expires_in > 0 ? payload.expires_in : 3600
  return {
    accessToken: payload.access_token,
    refreshToken:
      typeof payload.refresh_token === 'string' && payload.refresh_token.length > 0
        ? payload.refresh_token
        : previousRefreshToken,
    expiresAt: now + expiresIn * 1000,
    scope: typeof payload.scope === 'string' ? payload.scope : '',
    tokenType: typeof payload.token_type === 'string' ? payload.token_type : 'Bearer',
  }
}

async function requestToken(body: Record<string, string>): Promise<TokenResponse> {
  let response: Response
  try {
    response = await fetch(SPOTIFY_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body),
      cache: 'no-store',
    })
  } catch {
    throw new SpotifyAuthError(
      'Could not reach Spotify to finish signing in. Check your connection and try again.',
      'network',
    )
  }

  let payload: TokenResponse = {}
  try {
    payload = (await response.json()) as TokenResponse
  } catch {
    // Handled below as an empty payload.
  }

  if (!response.ok) {
    const code = payload.error ?? `http_${response.status}`
    throw new SpotifyAuthError(describeAuthError(code), code)
  }
  return payload
}

/**
 * Validate the OAuth callback and exchange the code for tokens.
 * Throws SpotifyAuthError with a user-presentable message on failure.
 */
export async function completeAuthorization(search: string, config: SpotifyConfig): Promise<StoredAuth> {
  const params = new URLSearchParams(search)
  const oauthError = params.get('error')
  if (oauthError) {
    clearPendingAuthorization()
    throw new SpotifyAuthError(describeAuthError(oauthError), oauthError)
  }

  const code = params.get('code')
  const state = params.get('state')
  if (!code) {
    clearPendingAuthorization()
    throw new SpotifyAuthError(describeAuthError('missing_code'), 'missing_code')
  }

  const pending = readPending()
  if (!pending || !state || pending.state !== state) {
    clearPendingAuthorization()
    throw new SpotifyAuthError(describeAuthError('invalid_state'), 'invalid_state')
  }
  if (Date.now() - pending.createdAt > PENDING_MAX_AGE_MS) {
    clearPendingAuthorization()
    throw new SpotifyAuthError(describeAuthError('pending_expired'), 'pending_expired')
  }

  try {
    const payload = await requestToken({
      client_id: config.clientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: pending.redirectUri,
      code_verifier: pending.verifier,
    })
    const auth = toStoredAuth(payload)
    writeStoredAuth(auth)
    return auth
  } finally {
    clearPendingAuthorization()
  }
}

/**
 * Refresh the access token. Throws SpotifyAuthError('invalid_grant') when the
 * refresh token is no longer valid; other failures (network, server) keep the
 * stored session intact so polling can retry.
 */
export async function refreshAccessToken(auth: StoredAuth, clientId: string): Promise<StoredAuth> {
  if (!auth.refreshToken) {
    throw new SpotifyAuthError(describeAuthError('invalid_grant'), 'invalid_grant')
  }
  const payload = await requestToken({
    client_id: clientId,
    grant_type: 'refresh_token',
    refresh_token: auth.refreshToken,
  })
  const next = toStoredAuth(payload, auth.refreshToken)
  writeStoredAuth(next)
  return next
}
