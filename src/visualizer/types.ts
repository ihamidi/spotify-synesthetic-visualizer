import type * as THREE from 'three'
import type { AudioFrame } from '../lib/audio/analysis'

export type VisualStyle = 'liquid' | 'geometry' | 'particles'

/** Linear-space working colours that the engine interpolates smoothly toward a target palette. */
export interface VisualPalette {
  primary: THREE.Color
  secondary: THREE.Color
  accent: THREE.Color
  background: THREE.Color
  highlight: THREE.Color
}

/** Per-frame data handed to the active scene. Audio-derived values are already intensity-scaled. */
export interface SceneUpdate {
  audio: AudioFrame
  palette: VisualPalette
  spectrumTexture: THREE.DataTexture
  /** Seconds since the engine started. */
  time: number
  /** Clamped frame delta in seconds. */
  dt: number
  /** Intensity setting, 0..2. */
  intensity: number
  /** Width / height of the stage. */
  aspect: number
  /** Smoothed pointer position, -1..1. */
  pointerX: number
  pointerY: number
  /** 0..1 envelope fired when the track changes, decays over ~2.5s. */
  trackPulse: number
  /** True when the user prefers reduced ambient motion. */
  reducedMotion: boolean
}

export interface VisualScene {
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  update(update: SceneUpdate): void
  resize(width: number, height: number, pixelRatio: number): void
  dispose(): void
}

/** Camera distance multiplier that keeps structures framed on portrait screens. */
export function portraitFit(aspect: number): number {
  return Math.max(1, Math.min(2.4, 0.92 / Math.max(aspect, 0.35)))
}

/** Scale an audio-driven value by the user's intensity setting (0..2), with headroom. */
export function drive(value: number, intensity: number, max = 1.6): number {
  return Math.min(max, Math.max(0, value * intensity))
}
