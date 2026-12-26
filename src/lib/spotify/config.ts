import type { SpotifyConfig } from './types'

export function getSpotifyConfig(): SpotifyConfig | null {
  const clientId = (import.meta.env.VITE_SPOTIFY_CLIENT_ID ?? '').trim()
  if (!clientId) return null

  const configuredRedirect = (import.meta.env.VITE_SPOTIFY_REDIRECT_URI ?? '').trim()
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const redirectUri = configuredRedirect || (origin ? `${origin}/callback` : '')
  if (!redirectUri) return null

  return { clientId, redirectUri }
}

/** The path part of the redirect URI (Spotify redirects here with ?code=...&state=...). */
export function getRedirectPath(redirectUri: string): string {
  try {
    const path = new URL(redirectUri).pathname
    return path === '' ? '/' : path
  } catch {
    return '/callback'
  }
}
