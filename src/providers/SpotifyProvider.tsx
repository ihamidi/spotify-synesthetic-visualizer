import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { fetchCurrentlyPlaying, SpotifyApiError } from '../lib/spotify/api'
import {
  beginAuthorization,
  clearPendingAuthorization,
  clearStoredAuth,
  completeAuthorization,
  describeAuthError,
  isTokenExpiring,
  readStoredAuth,
  refreshAccessToken,
  SpotifyAuthError,
} from '../lib/spotify/auth'
import { getRedirectPath, getSpotifyConfig } from '../lib/spotify/config'
import type { NowPlaying, PlaybackState, SpotifyConfig, StoredAuth } from '../lib/spotify/types'
import { SpotifyContext } from './spotify-context'
import type { SpotifyContextValue, SpotifyStatus } from './spotify-context'

const POLL_PLAYING_MS = 2500
const POLL_IDLE_MS = 3500
const MAX_BACKOFF_MS = 15_000

function describeError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  return 'Something went wrong while talking to Spotify.'
}

export function SpotifyProvider({ children }: { children: ReactNode }) {
  const [config] = useState<SpotifyConfig | null>(() => getSpotifyConfig())
  const [initialAuth] = useState<StoredAuth | null>(() => (config ? readStoredAuth() : null))
  const authRef = useRef<StoredAuth | null>(initialAuth)
  const refreshPromiseRef = useRef<Promise<StoredAuth | null> | null>(null)
  const callbackStartedRef = useRef(false)
  const failureCountRef = useRef(0)

  const callbackPath = config ? getRedirectPath(config.redirectUri) : null
  const [status, setStatus] = useState<SpotifyStatus>(() => {
    if (!config) return 'unconfigured'
    if (callbackPath && typeof window !== 'undefined' && window.location.pathname === callbackPath) {
      const params = new URLSearchParams(window.location.search)
      if (params.has('code') || params.has('error')) return 'connecting'
    }
    return initialAuth ? 'connected' : 'disconnected'
  })
  const [nowPlaying, setNowPlaying] = useState<NowPlaying | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pollNonce, setPollNonce] = useState(0)

  // 1. Finish the OAuth redirect: validate state, exchange the code, clean the URL.
  useEffect(() => {
    if (!config || !callbackPath) return
    const url = new URL(window.location.href)
    if (url.pathname !== callbackPath) return
    if (callbackStartedRef.current) return
    callbackStartedRef.current = true

    const search = url.search
    const hasResponse = url.searchParams.has('code') || url.searchParams.has('error')

    if (!hasResponse) {
      window.history.replaceState({}, '', '/')
      return
    }

    void (async () => {
      try {
        const auth = await completeAuthorization(search, config)
        authRef.current = auth
        failureCountRef.current = 0
        setStatus('connected')
        setError(null)
      } catch (authError) {
        const existing = readStoredAuth()
        authRef.current = existing
        setStatus(existing ? 'connected' : 'disconnected')
        setNowPlaying(null)
        setError(describeError(authError))
      } finally {
        // Remove ?code/&state from the address bar so a refresh cannot replay the callback.
        window.history.replaceState({}, '', '/')
      }
    })()
  }, [config, callbackPath])

  // 2. Poll "currently playing" while connected, refreshing tokens as needed.
  useEffect(() => {
    if (!config || status !== 'connected') return

    let stopped = false
    let timer: number | undefined
    let abort: AbortController | null = null
    let polling = false

    const schedule = (delayMs: number) => {
      if (stopped) return
      if (timer !== undefined) window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        void poll()
      }, delayMs)
    }

    const refreshAuth = async (force: boolean): Promise<StoredAuth | null> => {
      const current = authRef.current
      if (!current) return null
      if (!force && !isTokenExpiring(current)) return current
      if (!current.refreshToken) return null

      if (refreshPromiseRef.current) return refreshPromiseRef.current

      const promise = (async (): Promise<StoredAuth | null> => {
        try {
          const next = await refreshAccessToken(current, config.clientId)
          authRef.current = next
          return next
        } catch (refreshError) {
          if (refreshError instanceof SpotifyAuthError && refreshError.code === 'invalid_grant') {
            authRef.current = null
            clearStoredAuth()
            return null
          }
          throw refreshError
        } finally {
          refreshPromiseRef.current = null
        }
      })()
      refreshPromiseRef.current = promise
      return promise
    }

    const expireSession = (message: string | null) => {
      authRef.current = null
      clearStoredAuth()
      setNowPlaying(null)
      setStatus('disconnected')
      setError(message)
    }

    const backoff = () => {
      failureCountRef.current = Math.min(failureCountRef.current + 1, 4)
      const delay = Math.min(3000 * 2 ** (failureCountRef.current - 1), MAX_BACKOFF_MS)
      schedule(delay)
    }

    const poll = async (): Promise<void> => {
      if (stopped || polling) return
      polling = true
      try {
        let auth = await refreshAuth(false)
        if (!auth) {
          if (!stopped) expireSession(describeAuthError('invalid_grant'))
          return
        }

        let next: NowPlaying | null
        try {
          abort = new AbortController()
          next = await fetchCurrentlyPlaying(auth.accessToken, abort.signal)
        } catch (fetchError) {
          if (fetchError instanceof SpotifyApiError && fetchError.kind === 'unauthorized') {
            // Access token was rejected before its recorded expiry: refresh once and retry.
            auth = await refreshAuth(true)
            if (!auth) {
              if (!stopped) expireSession(describeAuthError('invalid_grant'))
              return
            }
            abort = new AbortController()
            next = await fetchCurrentlyPlaying(auth.accessToken, abort.signal)
          } else {
            throw fetchError
          }
        }

        if (stopped) return
        failureCountRef.current = 0
        setNowPlaying(next)
        setError(null)
        schedule(next?.isPlaying ? POLL_PLAYING_MS : POLL_IDLE_MS)
      } catch (pollError) {
        if (stopped) return
        if (pollError instanceof Error && pollError.name === 'AbortError') return

        if (pollError instanceof SpotifyApiError) {
          if (pollError.kind === 'unauthorized') {
            expireSession('Your Spotify session expired. Reconnect to continue.')
            return
          }
          if (pollError.kind === 'rate_limited') {
            setError(pollError.message)
            schedule(pollError.retryAfterMs ?? 5000)
            return
          }
          setError(pollError.message)
          backoff()
          return
        }

        if (pollError instanceof SpotifyAuthError) {
          const fatal =
            pollError.code === 'invalid_grant' ||
            pollError.code === 'invalid_token' ||
            pollError.code === 'http_400' ||
            pollError.code === 'http_401'
          if (fatal) {
            expireSession(pollError.message)
            return
          }
          setError('Could not refresh the Spotify session. Retrying…')
          backoff()
          return
        }

        if (pollError instanceof TypeError) {
          setError('Could not reach Spotify. Check your internet connection. Retrying…')
        } else {
          setError(describeError(pollError))
        }
        backoff()
      } finally {
        polling = false
      }
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !stopped) {
        if (timer !== undefined) window.clearTimeout(timer)
        void poll()
      }
    }

    void poll()
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      stopped = true
      if (timer !== undefined) window.clearTimeout(timer)
      abort?.abort()
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [config, status, pollNonce])

  const connect = useCallback(() => {
    if (!config) return
    setError(null)
    void beginAuthorization(config)
      .then((url) => {
        window.location.assign(url)
      })
      .catch((authError: unknown) => {
        setError(describeError(authError))
      })
  }, [config])

  const disconnect = useCallback(() => {
    clearStoredAuth()
    clearPendingAuthorization()
    authRef.current = null
    refreshPromiseRef.current = null
    failureCountRef.current = 0
    setNowPlaying(null)
    setError(null)
    setStatus(config ? 'disconnected' : 'unconfigured')
  }, [config])

  const refreshNow = useCallback(() => {
    setPollNonce((value) => value + 1)
  }, [])

  const clearError = useCallback(() => {
    setError(null)
  }, [])

  const playback: PlaybackState = nowPlaying
    ? nowPlaying.isPlaying
      ? 'playing'
      : 'paused'
    : 'idle'

  const value = useMemo<SpotifyContextValue>(
    () => ({
      configured: config !== null,
      status,
      nowPlaying,
      playback,
      error,
      redirectUri: config?.redirectUri ?? null,
      connect,
      disconnect,
      refreshNow,
      clearError,
    }),
    [config, status, nowPlaying, playback, error, connect, disconnect, refreshNow, clearError],
  )

  return <SpotifyContext.Provider value={value}>{children}</SpotifyContext.Provider>
}
