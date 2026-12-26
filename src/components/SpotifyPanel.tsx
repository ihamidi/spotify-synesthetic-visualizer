import { useRef, useState } from 'react'
import { useDismiss } from '../hooks/useDismiss'
import { copyText } from '../lib/clipboard'
import { formatArtists } from '../lib/format'
import { useSpotify } from '../providers/spotify-context'
import { ErrorNotice } from './ErrorNotice'
import {
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  CopyIcon,
  ExternalLinkIcon,
  RefreshIcon,
  SpotifyIcon,
} from './icons'

interface SpotifyPanelProps {
  open: boolean
  onToggle: () => void
  onClose: () => void
}

const DASHBOARD_URL = 'https://developer.spotify.com/dashboard'

function alternateLoopback(uri: string): string {
  if (uri.includes('127.0.0.1')) return uri.replace('127.0.0.1', 'localhost')
  if (uri.includes('localhost')) return uri.replace('localhost', '127.0.0.1')
  return uri
}

/** Spotify status pill plus a popover with setup guidance and connection controls. */
export function SpotifyPanel({ open, onToggle, onClose }: SpotifyPanelProps) {
  const anchorRef = useRef<HTMLDivElement>(null)
  useDismiss(anchorRef, open, onClose)

  const { configured, status, nowPlaying, error, redirectUri, connect, disconnect, refreshNow, clearError } =
    useSpotify()
  const [copied, setCopied] = useState<string | null>(null)

  const effectiveRedirect =
    redirectUri ??
    (typeof window === 'undefined' ? 'http://localhost:5173/callback' : `${window.location.origin}/callback`)
  const alternateRedirect = alternateLoopback(effectiveRedirect)

  const handleCopy = (value: string, key: string) => {
    void copyText(value).then((ok) => {
      if (!ok) return
      setCopied(key)
      window.setTimeout(() => {
        setCopied((current) => (current === key ? null : current))
      }, 1800)
    })
  }

  const pillLabel =
    status === 'unconfigured'
      ? 'Spotify setup'
      : status === 'disconnected'
        ? 'Connect Spotify'
        : status === 'connecting'
          ? 'Connecting…'
          : 'Spotify connected'

  return (
    <div className="panel-anchor" ref={anchorRef}>
      <button
        type="button"
        className={`pill${open ? ' is-open' : ''}${status === 'connected' ? ' is-connected' : ''}`}
        onClick={onToggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls="spotify-panel"
        title="Spotify status and setup"
      >
        <SpotifyIcon size={16} className="pill__icon" />
        <span className="pill__text">{pillLabel}</span>
        {status === 'connecting' ? (
          <span className="spinner spinner--xs" aria-hidden="true" />
        ) : (
          <ChevronDownIcon size={14} className="pill__chevron" />
        )}
      </button>

      {open ? (
        <div className="popover" id="spotify-panel" role="dialog" aria-label="Spotify connection">
          <div className="popover__head">
            <h2 className="popover__title">
              <SpotifyIcon size={18} /> Spotify
            </h2>
            <button type="button" className="icon-btn icon-btn--sm" onClick={onClose} aria-label="Close Spotify panel">
              <CloseIcon size={16} />
            </button>
          </div>

          {!configured || status === 'unconfigured' ? (
            <>
              <p className="popover__lead">
                Show the track that is playing and borrow its album-art colours. You only need a free Spotify
                Developer app and its public Client ID — never a client secret.
              </p>
              <ol className="steps">
                <li>
                  <strong>Create an app</strong> in the{' '}
                  <a href={DASHBOARD_URL} target="_blank" rel="noreferrer">
                    Spotify Developer Dashboard <ExternalLinkIcon size={12} />
                  </a>
                  . Choose “Web API” if asked which APIs you plan to use.
                </li>
                <li>
                  <strong>Add this Redirect URI</strong> in the app’s settings. It must match exactly:
                  <span className="code-row">
                    <code className="code">{effectiveRedirect}</code>
                    <button
                      type="button"
                      className="icon-btn icon-btn--sm"
                      onClick={() => handleCopy(effectiveRedirect, 'primary')}
                      aria-label="Copy redirect URI"
                      title="Copy redirect URI"
                    >
                      {copied === 'primary' ? <CheckIcon size={15} /> : <CopyIcon size={15} />}
                    </button>
                  </span>
                  {alternateRedirect !== effectiveRedirect ? (
                    <>
                      <span className="popover__hint">Using the other local address? Register this one too:</span>
                      <span className="code-row">
                        <code className="code">{alternateRedirect}</code>
                        <button
                          type="button"
                          className="icon-btn icon-btn--sm"
                          onClick={() => handleCopy(alternateRedirect, 'alternate')}
                          aria-label="Copy alternate redirect URI"
                          title="Copy alternate redirect URI"
                        >
                          {copied === 'alternate' ? <CheckIcon size={15} /> : <CopyIcon size={15} />}
                        </button>
                      </span>
                    </>
                  ) : null}
                </li>
                <li>
                  <strong>Create a file named</strong> <code className="code code--inline">.env.local</code> in the
                  project folder with your Client ID, then restart the dev server:
                  <code className="code code-block">VITE_SPOTIFY_CLIENT_ID=your_client_id</code>
                </li>
                <li>
                  <strong>Reload and connect.</strong> Under the app’s <em>User Management</em>, add the Spotify
                  account you sign in with — development-mode apps only accept listed accounts.
                </li>
              </ol>
              <p className="popover__note">
                Everything else already works without Spotify: audio capture and all three visual scenes run
                independently.
              </p>
            </>
          ) : status === 'disconnected' ? (
            <>
              <p className="popover__lead">
                Your Client ID is configured. Connect your Spotify account to read what is currently playing. Access
                is read-only — the app cannot control playback.
              </p>
              {error ? <ErrorNotice message={error} onDismiss={clearError} retryLabel="Retry" onRetry={connect} /> : null}
              <div className="popover__actions">
                <button type="button" className="btn btn--primary" onClick={connect}>
                  <SpotifyIcon size={16} /> Connect Spotify
                </button>
              </div>
              <p className="popover__note">
                Redirect URI in use: <code className="code code--inline">{effectiveRedirect}</code>
              </p>
              <p className="popover__note">
                “Redirect URI mismatch” means the URI above is not listed in your Spotify app settings. If sign-in
                is refused, confirm your account is added under User Management.
              </p>
            </>
          ) : status === 'connecting' ? (
            <div className="loading-row">
              <span className="spinner spinner--lg" aria-hidden="true" />
              <p>Finishing Spotify sign-in and loading your playback…</p>
            </div>
          ) : (
            <>
              <div className="status-card">
                <span className="pill__dot pill__dot--spotify" aria-hidden="true" />
                <div className="status-card__body">
                  <p className="status-card__title">
                    {nowPlaying ? (nowPlaying.isPlaying ? 'Playing now' : 'Paused') : 'Connected — nothing playing'}
                  </p>
                  <p className="status-card__detail">
                    {nowPlaying
                      ? `${nowPlaying.trackName} · ${formatArtists(nowPlaying.artists)}`
                      : 'Start playback in Spotify to see track details here.'}
                  </p>
                </div>
              </div>
              {error ? (
                <ErrorNotice
                  message={error}
                  onRetry={() => {
                    clearError()
                    refreshNow()
                  }}
                  onDismiss={clearError}
                />
              ) : null}
              <div className="popover__actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    clearError()
                    refreshNow()
                  }}
                >
                  <RefreshIcon size={15} /> Refresh now
                </button>
                <button type="button" className="btn btn--ghost" onClick={disconnect}>
                  Disconnect
                </button>
              </div>
              <p className="popover__note">
                Playback access is read-only. Album-art colours ease into the visuals; audio is captured locally
                from your PC, never from Spotify.
              </p>
            </>
          )}
        </div>
      ) : null}
    </div>
  )
}
