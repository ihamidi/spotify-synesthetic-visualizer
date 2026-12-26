import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { SILENT_AUDIO_FRAME, SPECTRUM_BANDS } from '../lib/audio/analysis'
import type { AudioFrame } from '../lib/audio/analysis'
import type { PaletteDefinition } from '../lib/palette/extract'
import type { SceneUpdate, VisualPalette, VisualScene, VisualStyle } from './types'
import { createLiquidScene } from './scenes/liquid'
import { createGeometryScene } from './scenes/geometry'
import { createParticlesScene } from './scenes/particles'

export interface VisualizerEngineOptions {
  canvas: HTMLCanvasElement
  style: VisualStyle
  palette: PaletteDefinition
  intensity: number
  trackId: string | null
  reducedMotion: boolean
  getAudioFrame: () => AudioFrame
  onContextLost?: () => void
  onContextRestored?: () => void
}

export interface VisualizerEngine {
  setStyle(style: VisualStyle): void
  setPalette(palette: PaletteDefinition): void
  setIntensity(intensity: number): void
  setTrackId(trackId: string | null): void
  setReducedMotion(reduced: boolean): void
  resize(width: number, height: number): void
  start(): void
  dispose(): void
}

interface BloomPreset {
  strength: number
  radius: number
  threshold: number
}

const BLOOM_PRESETS: Record<VisualStyle, BloomPreset> = {
  liquid: { strength: 0.46, radius: 0.58, threshold: 0.38 },
  geometry: { strength: 0.5, radius: 0.5, threshold: 0.3 },
  particles: { strength: 0.6, radius: 0.68, threshold: 0.26 },
}

const PALETTE_TAU = 0.5
const POINTER_TAU = 0.16
const INTENSITY_TAU = 0.12
const TRACK_PULSE_TAU = 0.62
const MAX_DEVICE_PIXELS = 3_200_000

function computePixelRatio(width: number, height: number): number {
  const device = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1
  const areaCap = Math.sqrt(MAX_DEVICE_PIXELS / Math.max(1, width * height))
  return Math.max(1, Math.min(1.75, device, areaCap))
}

/**
 * Owns the WebGL renderer, post-processing chain, scene instances and the
 * animation loop. One engine is created per canvas; call `dispose()` to release
 * every GPU resource.
 */
export function createVisualizerEngine(options: VisualizerEngineOptions): VisualizerEngine {
  const { canvas } = options

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    stencil: false,
    powerPreference: 'high-performance',
  })
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.04
  renderer.setClearColor(0x05060a, 1)

  const scenes: Record<VisualStyle, VisualScene> = {
    liquid: createLiquidScene(),
    geometry: createGeometryScene(),
    particles: createParticlesScene(),
  }

  let currentStyle: VisualStyle = options.style

  const composer = new EffectComposer(renderer)
  const renderPass = new RenderPass(scenes[currentStyle].scene, scenes[currentStyle].camera)
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(1, 1),
    BLOOM_PRESETS[currentStyle].strength,
    BLOOM_PRESETS[currentStyle].radius,
    BLOOM_PRESETS[currentStyle].threshold,
  )
  const outputPass = new OutputPass()
  composer.addPass(renderPass)
  composer.addPass(bloomPass)
  composer.addPass(outputPass)

  // --- Audio spectrum → 64×1 RGBA data texture sampled by the shaders ---------
  const spectrumData = new Uint8Array(SPECTRUM_BANDS * 4)
  const spectrumTexture = new THREE.DataTexture(spectrumData, SPECTRUM_BANDS, 1, THREE.RGBAFormat)
  spectrumTexture.minFilter = THREE.LinearFilter
  spectrumTexture.magFilter = THREE.LinearFilter
  spectrumTexture.wrapS = THREE.ClampToEdgeWrapping
  spectrumTexture.wrapT = THREE.ClampToEdgeWrapping
  spectrumTexture.generateMipmaps = false
  spectrumTexture.needsUpdate = true

  // --- Smoothed palette (working) + target ------------------------------------
  const workingPalette: VisualPalette = {
    primary: new THREE.Color(options.palette.primary),
    secondary: new THREE.Color(options.palette.secondary),
    accent: new THREE.Color(options.palette.accent),
    background: new THREE.Color(options.palette.background),
    highlight: new THREE.Color(options.palette.highlight),
  }
  const targetPalette: VisualPalette = {
    primary: workingPalette.primary.clone(),
    secondary: workingPalette.secondary.clone(),
    accent: workingPalette.accent.clone(),
    background: workingPalette.background.clone(),
    highlight: workingPalette.highlight.clone(),
  }

  let width = 1280
  let height = 720
  let aspect = 16 / 9
  let pixelRatio = 1

  let elapsed = 0
  let currentTrackId = options.trackId
  let trackPulse = 0
  let intensityTarget = options.intensity
  let intensityShown = options.intensity
  let reducedMotion = options.reducedMotion

  const pointerTarget = new THREE.Vector2(0, 0)
  let pointerX = 0
  let pointerY = 0

  let running = false
  let disposed = false
  let contextLost = false
  let rafId = 0
  let lastTimestamp = 0

  const sceneUpdate: SceneUpdate = {
    audio: SILENT_AUDIO_FRAME,
    palette: workingPalette,
    spectrumTexture,
    time: 0,
    dt: 1 / 60,
    intensity: 1,
    aspect,
    pointerX: 0,
    pointerY: 0,
    trackPulse: 0,
    reducedMotion: false,
  }

  function resize(nextWidth: number, nextHeight: number): void {
    if (disposed) return
    width = Math.max(1, Math.round(nextWidth))
    height = Math.max(1, Math.round(nextHeight))
    aspect = width / height
    pixelRatio = computePixelRatio(width, height)

    renderer.setPixelRatio(pixelRatio)
    renderer.setSize(width, height, false)
    composer.setPixelRatio(pixelRatio)
    composer.setSize(width, height)

    for (const scene of Object.values(scenes)) {
      scene.resize(width, height, pixelRatio)
    }
  }

  function setStyle(style: VisualStyle): void {
    if (disposed || style === currentStyle) return
    currentStyle = style
    const next = scenes[style]
    renderPass.scene = next.scene
    renderPass.camera = next.camera
    const preset = BLOOM_PRESETS[style]
    bloomPass.radius = preset.radius
    bloomPass.threshold = preset.threshold
    bloomPass.strength = preset.strength
    if (trackPulse < 0.35) trackPulse = 0.35
  }

  function setPalette(palette: PaletteDefinition): void {
    targetPalette.primary.set(palette.primary)
    targetPalette.secondary.set(palette.secondary)
    targetPalette.accent.set(palette.accent)
    targetPalette.background.set(palette.background)
    targetPalette.highlight.set(palette.highlight)
  }

  function setIntensity(value: number): void {
    intensityTarget = Math.min(2, Math.max(0, value))
  }

  function setTrackId(trackId: string | null): void {
    if (trackId === currentTrackId) return
    currentTrackId = trackId
    trackPulse = 1
  }

  function setReducedMotion(value: boolean): void {
    reducedMotion = value
  }

  const handlePointerMove = (event: PointerEvent): void => {
    const viewWidth = Math.max(1, window.innerWidth)
    const viewHeight = Math.max(1, window.innerHeight)
    pointerTarget.set(
      Math.min(1, Math.max(-1, (event.clientX / viewWidth) * 2 - 1)),
      Math.min(1, Math.max(-1, (event.clientY / viewHeight) * 2 - 1)),
    )
  }

  const handlePointerLeave = (): void => {
    pointerTarget.set(0, 0)
  }

  const handleContextLost = (event: Event): void => {
    event.preventDefault()
    if (disposed) return
    contextLost = true
    if (rafId) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
    options.onContextLost?.()
  }

  const handleContextRestored = (): void => {
    if (disposed) return
    contextLost = false
    lastTimestamp = 0
    spectrumTexture.needsUpdate = true
    options.onContextRestored?.()
    if (running && rafId === 0) {
      rafId = requestAnimationFrame(tick)
    }
  }

  function renderFrame(timestamp: number): void {
    const rawDelta = lastTimestamp === 0 ? 1 / 60 : (timestamp - lastTimestamp) / 1000
    lastTimestamp = timestamp
    if (rawDelta <= 0) return
    const dt = Math.min(Math.max(rawDelta, 0.0005), 0.05)
    elapsed += dt

    // Smooth the user-facing controls.
    const pointerK = 1 - Math.exp(-dt / POINTER_TAU)
    pointerX += (pointerTarget.x - pointerX) * pointerK
    pointerY += (pointerTarget.y - pointerY) * pointerK
    intensityShown += (intensityTarget - intensityShown) * (1 - Math.exp(-dt / INTENSITY_TAU))
    trackPulse *= Math.exp(-dt / TRACK_PULSE_TAU)
    if (trackPulse < 0.0005) trackPulse = 0

    // Ease the palette toward the new track's colours instead of snapping.
    const paletteK = 1 - Math.exp(-dt / PALETTE_TAU)
    workingPalette.primary.lerp(targetPalette.primary, paletteK)
    workingPalette.secondary.lerp(targetPalette.secondary, paletteK)
    workingPalette.accent.lerp(targetPalette.accent, paletteK)
    workingPalette.background.lerp(targetPalette.background, paletteK)
    workingPalette.highlight.lerp(targetPalette.highlight, paletteK)

    // Snapshot the real analyser frame into the spectrum texture.
    const frame = options.getAudioFrame()
    const active = frame.active
    for (let band = 0; band < SPECTRUM_BANDS; band += 1) {
      const sample = active ? Math.min(1, Math.max(0, frame.spectrum[band])) : 0
      const byte = Math.round(sample * 255)
      const offset = band * 4
      spectrumData[offset] = byte
      spectrumData[offset + 1] = byte
      spectrumData[offset + 2] = byte
      spectrumData[offset + 3] = 255
    }
    spectrumTexture.needsUpdate = true

    // Bloom breathes with the music.
    const bloomBase = BLOOM_PRESETS[currentStyle].strength
    const energy = active ? frame.energy * intensityShown : 0
    const beat = active ? frame.beatPulse * Math.min(1.25, 0.45 + intensityShown * 0.55) : 0
    const bloomTarget = Math.min(
      1.9,
      bloomBase + energy * 0.26 + beat * 0.2 + trackPulse * 0.16 + (intensityShown - 1) * 0.05,
    )
    bloomPass.strength += (Math.max(0.2, bloomTarget) - bloomPass.strength) * (1 - Math.exp(-dt / 0.18))

    renderer.setClearColor(workingPalette.background, 1)

    sceneUpdate.audio = frame
    sceneUpdate.time = elapsed
    sceneUpdate.dt = dt
    sceneUpdate.intensity = intensityShown
    sceneUpdate.aspect = aspect
    sceneUpdate.pointerX = pointerX
    sceneUpdate.pointerY = pointerY
    sceneUpdate.trackPulse = trackPulse
    sceneUpdate.reducedMotion = reducedMotion
    sceneUpdate.palette = workingPalette
    sceneUpdate.spectrumTexture = spectrumTexture

    const activeScene = scenes[currentStyle]
    activeScene.update(sceneUpdate)
    composer.render(dt)
  }

  function tick(timestamp: number): void {
    rafId = 0
    if (!running || disposed) return
    if (contextLost) return
    rafId = requestAnimationFrame(tick)
    renderFrame(timestamp)
  }

  function start(): void {
    if (running || disposed) return
    running = true
    lastTimestamp = 0
    if (!contextLost && rafId === 0) {
      rafId = requestAnimationFrame(tick)
    }
  }

  function dispose(): void {
    if (disposed) return
    disposed = true
    running = false
    if (rafId) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
    window.removeEventListener('pointermove', handlePointerMove)
    window.removeEventListener('pointerleave', handlePointerLeave)
    canvas.removeEventListener('webglcontextlost', handleContextLost)
    canvas.removeEventListener('webglcontextrestored', handleContextRestored)

    for (const scene of Object.values(scenes)) {
      scene.dispose()
    }
    spectrumTexture.dispose()
    for (const pass of composer.passes) {
      pass.dispose()
    }
    composer.dispose()
    renderer.dispose()
    try {
      renderer.forceContextLoss()
    } catch {
      // The context may already be gone (e.g. the tab was closing).
    }
  }

  window.addEventListener('pointermove', handlePointerMove, { passive: true })
  window.addEventListener('pointerleave', handlePointerLeave)
  canvas.addEventListener('webglcontextlost', handleContextLost)
  canvas.addEventListener('webglcontextrestored', handleContextRestored)

  const initialWidth = canvas.clientWidth || (typeof window === 'undefined' ? 1280 : window.innerWidth) || 1280
  const initialHeight = canvas.clientHeight || (typeof window === 'undefined' ? 720 : window.innerHeight) || 720
  resize(initialWidth, initialHeight)

  return {
    setStyle,
    setPalette,
    setIntensity,
    setTrackId,
    setReducedMotion,
    resize,
    start,
    dispose,
  }
}
