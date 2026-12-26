import { useEffect, useState } from 'react'
import { formatArtists, formatDuration } from '../lib/format'
import { useSpotify } from '../providers/spotify-context'
import { ErrorNotice } from './ErrorNotice'
import { MusicIcon, PauseIcon, PlayIcon, SpotifyIcon } from './icons'

interface NowPlayingCardProps {
  onOpenSpotify: () => void
}

interface LiveProgress {
  key: string
  value: number
}

/** Bottom-left overlay card: artwork, track metadata, playback state and progress. */
export function NowPlayingCard({ onOpenSpotify }: NowPlayingCardProps) {
  const { configured, status, nowPlaying, error, connect, refreshNow, clearError } = useSpotify()
  const [brokenArt, setBrokenArt] = useState<string | null>(null)
  const [liveProgress, setLiveProgress] = useState<LiveProgress | null>(null)

  // Tick locally between polls so the progress bar glides instead of jumping every 2.5s.
  useEffect(() => {
    if (!nowPlaying || !nowPlaying.isPlaying) return
    const snapshot = nowPlaying
    const key = `${snapshot.trackId ?? ''}|${snapshot.fetchedAt}|${snapshot.progressMs}|${snapshot.durationMs}`
    const timer = window.setInterval(() => {
      const elapsed = Math.max(0, Date.now() - snapshot.fetchedAt)
      const raw = snapshot.progressMs + elapsed
      setLiveProgress({
        key,
        value: snapshot.durationMs > 0 ? Math.min(snapshot.durationMs, raw) : raw,
      })
    }, 250)
    return () => window.clearInterval(timer)
  }, [nowPlaying])

  const connected = status === 'connected'
  const artUrl = connected ? (nowPlaying?.albumArtUrl ?? null) : null
  const showArt = artUrl !== null && artUrl !== brokenArt

  const progressKey = nowPlaying
    ? `${nowPlaying.trackId ?? ''}|${nowPlaying.fetchedAt}|${nowPlaying.progressMs}|${nowPlaying.durationMs}`
    : ''
  const totalMs = nowPlaying?.durationMs ?? 0
  const rawProgress =
    nowPlaying && liveProgress && liveProgress.key === progressKey
      ? Math.max(nowPlaying.progressMs, liveProgress.value)
      : (nowPlaying?.progressMs ?? 0)
  const safeProgress = totalMs > 0 ? Math.min(totalMs, Math.max(0, rawProgress)) : Math.max(0, rawProgress)
  const percent = totalMs > 0 ? Math.min(100, Math.max(0, (safeProgress / totalMs) * 100)) : 0

  return (
    <section
      className={`now-playing glass${connected && nowPlaying?.isPlaying ? ' is-playing' : ''}`}
      aria-label="Now playing"
    >
      <div className="now-playing__art-wrap">
        {showArt && artUrl ? (
          <img
            className="now-playing__art"
            src={artUrl}
            alt={`${nowPlaying?.albumName ?? 'Album'} album art`}
            crossOrigin="anonymous"
            referrerPolicy="no-referrer"
            draggable={false}
            onError={() => setBrokenArt(artUrl)}
          />
        ) : (
          <div className="now-playing__art now-playing__art--placeholder" aria-hidden="true">
            {status === 'unconfigured' || status === 'disconnected' ? (
              <SpotifyIcon size={34} />
            ) : (
              <MusicIcon size={34} />
            )}
          </div>
        )}
      </div>

      <div className="now-playing__body">
        {!configured || status === 'unconfigured' ? (
          <>
            <p className="eyebrow">
              <span className="pill__dot pill__dot--idle" aria-hidden="true" /> Spotify · Not configured
            </p>
            <h2 className="now-playing__title">Connect Spotify</h2>
            <p className="now-playing__text">
              Add your public Client ID to show playback here and borrow colours from album art.
            </p>
            <button type="button" className="btn btn--primary btn--sm" onClick={onOpenSpotify}>
              <SpotifyIcon size={15} /> Setup guide
            </button>
          </>
        ) : status === 'disconnected' ? (
          <>
            <p className="eyebrow">
              <span className="pill__dot pill__dot--idle" aria-hidden="true" /> Spotify · Disconnected
            </p>
            <h2 className="now-playing__title">See what’s playing</h2>
            <p className="now-playing__text">
              Connect your account to show the current track, artist, album and artwork.
            </p>
            {error ? <ErrorNotice message={error} onDismiss={clearError} /> : null}
            <div className="now-playing__actions">
              <button type="button" className="btn btn--primary btn--sm" onClick={connect}>
                <SpotifyIcon size={15} /> Connect Spotify
              </button>
              <button type="button" className="btn btn--sm btn--ghost" onClick={onOpenSpotify}>
                Setup help
              </button>
            </div>
          </>
        ) : status === 'connecting' ? (
          <>
            <p className="eyebrow">
              <span className="spinner spinner--xs" aria-hidden="true" /> Spotify · Connecting
            </p>
            <h2 className="now-playing__title">Finishing sign-in…</h2>
            <p className="now-playing__text">
              Exchanging the authorization code with PKCE and loading your playback.
            </p>
          </>
        ) : nowPlaying ? (
          <>
            <p className="eyebrow">
              <span
                className={`status-glyph${nowPlaying.isPlaying ? ' is-playing' : ''}`}
                aria-hidden="true"
              >
                {nowPlaying.isPlaying ? <PlayIcon size={10} /> : <PauseIcon size={10} />}
              </span>
              {nowPlaying.isPlaying ? 'Playing' : 'Paused'}
              {nowPlaying.isEpisode ? ' · Podcast' : ''}
            </p>
            <h2 className="now-playing__title" title={nowPlaying.trackName}>
              {nowPlaying.trackUrl ? (
                <a href={nowPlaying.trackUrl} target="_blank" rel="noreferrer" title="Open in Spotify">
                  {nowPlaying.trackName}
                </a>
              ) : (
                nowPlaying.trackName
              )}
            </h2>
            <p className="now-playing__artist" title={formatArtists(nowPlaying.artists)}>
              {formatArtists(nowPlaying.artists)}
            </p>
            <p className="now-playing__album" title={nowPlaying.albumName}>
              {nowPlaying.albumName}
            </p>

            {totalMs > 0 ? (
              <div className="progress">
                <div
                  className="progress__track"
                  role="progressbar"
                  aria-label="Track progress"
                  aria-valuemin={0}
                  aria-valuemax={Math.round(totalMs / 1000)}
                  aria-valuenow={Math.round(safeProgress / 1000)}
                  aria-valuetext={`${formatDuration(safeProgress)} of ${formatDuration(totalMs)}`}
                >
                  <span className="progress__fill" style={{ width: `${percent}%` }} />
                </div>
                <div className="progress__times" aria-hidden="true">
                  <span>{formatDuration(safeProgress)}</span>
                  <span>{formatDuration(totalMs)}</span>
                </div>
              </div>
            ) : null}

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
          </>
        ) : (
          <>
            <p className="eyebrow">
              <span className="pill__dot pill__dot--spotify" aria-hidden="true" /> Spotify · Connected
            </p>
            <h2 className="now-playing__title">Nothing playing right now</h2>
            <p className="now-playing__text">
              Start a track in Spotify to see it here. Capture system audio so the visuals can move with the music.
            </p>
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
          </>
        )}
      </div>
    </section>
  )
}
