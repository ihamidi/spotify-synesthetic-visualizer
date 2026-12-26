import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { AudioPanel } from './components/AudioPanel'
import { NowPlayingCard } from './components/NowPlayingCard'
import { SpotifyPanel } from './components/SpotifyPanel'
import { VisualControls } from './components/VisualControls'
import { VisualizerStage } from './components/VisualizerStage'
import { ExitFullscreenIcon, FullscreenIcon, WaveIcon } from './components/icons'
import { useAlbumPalette } from './hooks/useAlbumPalette'
import { useFullscreen } from './hooks/useFullscreen'
import { useReducedMotion } from './hooks/useReducedMotion'
import { hexToRgbTriplet } from './lib/format'
import { loadPreferences, savePreferences } from './lib/preferences'
import type { Preferences } from './lib/preferences'
import { useAudioCapture } from './providers/audio-context'
import { useSpotify } from './providers/spotify-context'
import type { VisualStyle } from './visualizer/types'

type OpenPanel = 'spotify' | 'audio' | null

const STYLE_KEYS: Record<string, VisualStyle> = {
  '1': 'liquid',
  '2': 'geometry',
  '3': 'particles',
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

export default function App() {
  const appRef = useRef<HTMLDivElement>(null)
  const [preferences, setPreferences] = useState<Preferences>(() => loadPreferences())
  const [openPanel, setOpenPanel] = useState<OpenPanel>(null)

  const { nowPlaying } = useSpotify()
  const { status: audioStatus, getFrame } = useAudioCapture()
  const palette = useAlbumPalette(nowPlaying)
  const reducedMotion = useReducedMotion()
  const {
    isFullscreen,
    supported: fullscreenSupported,
    toggle: toggleFullscreen,
  } = useFullscreen(appRef)

  useEffect(() => {
    savePreferences(preferences)
  }, [preferences])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      if (isTypingTarget(event.target)) return

      const style = STYLE_KEYS[event.key]
      if (style) {
        setPreferences((current) => (current.style === style ? current : { ...current, style }))
        return
      }
      if (event.key === 'f' || event.key === 'F') {
        event.preventDefault()
        toggleFullscreen()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [toggleFullscreen])

  const changeStyle = (style: VisualStyle) => {
    setPreferences((current) => (current.style === style ? current : { ...current, style }))
  }

  const changeIntensity = (intensity: number) => {
    setPreferences((current) =>
      current.intensity === intensity ? current : { ...current, intensity },
    )
  }

  const togglePanel = (panel: Exclude<OpenPanel, null>) => {
    setOpenPanel((current) => (current === panel ? null : panel))
  }

  const paletteStyle = {
    '--accent-primary': palette.primary,
    '--accent-secondary': palette.secondary,
    '--accent-tertiary': palette.accent,
    '--accent-bg': palette.background,
    '--accent-highlight': palette.highlight,
    '--accent-primary-rgb': hexToRgbTriplet(palette.primary),
    '--accent-secondary-rgb': hexToRgbTriplet(palette.secondary),
    '--accent-tertiary-rgb': hexToRgbTriplet(palette.accent),
    '--accent-bg-rgb': hexToRgbTriplet(palette.background),
    '--accent-highlight-rgb': hexToRgbTriplet(palette.highlight),
  } as CSSProperties

  const showHint = audioStatus === 'idle' && openPanel !== 'audio'

  return (
    <div className="app" ref={appRef} style={paletteStyle}>
      <VisualizerStage
        style={preferences.style}
        palette={palette}
        intensity={preferences.intensity}
        trackId={nowPlaying?.trackId ?? null}
        reducedMotion={reducedMotion}
        getAudioFrame={getFrame}
      />

      <header className="topbar">
        <div className="brand">
          <span className="brand__mark" aria-hidden="true">
            <span className="brand__bar" />
            <span className="brand__bar" />
            <span className="brand__bar" />
            <span className="brand__bar" />
          </span>
          <span className="brand__text">
            <span className="brand__name">
              Synesthetic <span>Visualizer</span>
            </span>
            <span className="brand__sub">See what you hear</span>
          </span>
        </div>

        <div className="topbar__actions">
          <SpotifyPanel
            open={openPanel === 'spotify'}
            onToggle={() => togglePanel('spotify')}
            onClose={() => setOpenPanel(null)}
          />
          <AudioPanel
            open={openPanel === 'audio'}
            onToggle={() => togglePanel('audio')}
            onClose={() => setOpenPanel(null)}
          />
          {fullscreenSupported ? (
            <button
              type="button"
              className="icon-btn"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              aria-pressed={isFullscreen}
              title={`${isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'} (F)`}
            >
              {isFullscreen ? <ExitFullscreenIcon size={17} /> : <FullscreenIcon size={17} />}
            </button>
          ) : null}
        </div>
      </header>

      <div className="bottom">
        {showHint ? (
          <div className="hint" role="status">
            <span className="hint__pulse" aria-hidden="true" />
            <span className="hint__text">
              <strong>Make it move.</strong>{' '}
              <span className="hint__more">
                Capture system audio or an input so the visuals react to real sound.
              </span>
            </span>
            <button
              type="button"
              className="btn btn--sm btn--primary hint__cta"
              onClick={() => setOpenPanel('audio')}
            >
              <WaveIcon size={14} /> Add audio
            </button>
          </div>
        ) : null}

        <div className="bottom__row">
          <NowPlayingCard onOpenSpotify={() => setOpenPanel('spotify')} />
          <VisualControls
            style={preferences.style}
            onStyleChange={changeStyle}
            intensity={preferences.intensity}
            onIntensityChange={changeIntensity}
          />
        </div>
      </div>
    </div>
  )
}
