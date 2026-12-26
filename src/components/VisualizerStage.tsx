import { useEffect, useRef, useState } from 'react'
import type { AudioFrame } from '../lib/audio/analysis'
import type { PaletteDefinition } from '../lib/palette/extract'
import { createVisualizerEngine } from '../visualizer/engine'
import type { VisualizerEngine } from '../visualizer/engine'
import type { VisualStyle } from '../visualizer/types'

export interface VisualizerStageProps {
  style: VisualStyle
  palette: PaletteDefinition
  intensity: number
  trackId: string | null
  reducedMotion: boolean
  getAudioFrame: () => AudioFrame
}

function showFallback(container: HTMLElement, message: string): void {
  const box = document.createElement('div')
  box.className = 'stage__fallback'
  box.setAttribute('role', 'alert')

  const title = document.createElement('p')
  title.className = 'stage__fallback-title'
  title.textContent = 'Visuals unavailable'

  const detail = document.createElement('p')
  detail.textContent = message

  const hint = document.createElement('p')
  hint.className = 'stage__fallback-hint'
  hint.textContent = 'Enable WebGL 2 or hardware acceleration in your browser settings, then reload the page.'

  box.append(title, detail, hint)
  container.append(box)
}

/**
 * Hosts the Three.js canvas. The canvas and engine are created inside the
 * mount effect with a fresh canvas each time, which keeps React StrictMode's
 * double mount (and HMR) safe.
 */
export function VisualizerStage(props: VisualizerStageProps) {
  const { style, palette, intensity, trackId, reducedMotion } = props
  const containerRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<VisualizerEngine | null>(null)
  const latestRef = useRef(props)
  const [contextLost, setContextLost] = useState(false)

  // Keep the latest props available to the engine's long-lived render loop.
  useEffect(() => {
    latestRef.current = props
  })

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const canvas = document.createElement('canvas')
    canvas.className = 'stage__canvas'
    canvas.setAttribute('aria-hidden', 'true')
    container.prepend(canvas)

    let engine: VisualizerEngine
    try {
      const initial = latestRef.current
      engine = createVisualizerEngine({
        canvas,
        style: initial.style,
        palette: initial.palette,
        intensity: initial.intensity,
        trackId: initial.trackId,
        reducedMotion: initial.reducedMotion,
        getAudioFrame: () => latestRef.current.getAudioFrame(),
        onContextLost: () => setContextLost(true),
        onContextRestored: () => setContextLost(false),
      })
    } catch (error) {
      canvas.remove()
      showFallback(
        container,
        error instanceof Error && error.message
          ? `The WebGL renderer could not start (${error.message}).`
          : 'The WebGL renderer could not start in this browser.',
      )
      return
    }

    engineRef.current = engine

    const resize = () => {
      const rect = container.getBoundingClientRect()
      engine.resize(Math.max(1, Math.round(rect.width)), Math.max(1, Math.round(rect.height)))
    }
    resize()
    engine.start()

    let observer: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(resize)
      observer.observe(container)
    } else {
      window.addEventListener('resize', resize)
    }

    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', resize)
      if (engineRef.current === engine) engineRef.current = null
      engine.dispose()
      canvas.remove()
    }
  }, [])

  useEffect(() => {
    engineRef.current?.setStyle(style)
  }, [style])

  useEffect(() => {
    engineRef.current?.setPalette(palette)
  }, [palette])

  useEffect(() => {
    engineRef.current?.setIntensity(intensity)
  }, [intensity])

  useEffect(() => {
    engineRef.current?.setTrackId(trackId)
  }, [trackId])

  useEffect(() => {
    engineRef.current?.setReducedMotion(reducedMotion)
  }, [reducedMotion])

  return (
    <div className="stage" ref={containerRef} data-style={style}>
      {contextLost ? (
        <div className="stage__notice" role="status">
          Graphics context was interrupted — restoring…
        </div>
      ) : null}
    </div>
  )
}
