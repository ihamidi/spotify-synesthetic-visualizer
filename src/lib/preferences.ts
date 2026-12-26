import type { VisualStyle } from '../visualizer/types'

export interface Preferences {
  style: VisualStyle
  intensity: number
}

export const DEFAULT_PREFERENCES: Preferences = {
  style: 'liquid',
  intensity: 1,
}

const STORAGE_KEY = 'ssv.preferences.v1'
const STYLES: readonly VisualStyle[] = ['liquid', 'geometry', 'particles']

export function isVisualStyle(value: unknown): value is VisualStyle {
  return typeof value === 'string' && (STYLES as readonly string[]).includes(value)
}

export function parsePreferences(raw: unknown): Preferences {
  if (!raw || typeof raw !== 'object') return DEFAULT_PREFERENCES
  const record = raw as { style?: unknown; intensity?: unknown }
  const style = isVisualStyle(record.style) ? record.style : DEFAULT_PREFERENCES.style
  const intensity =
    typeof record.intensity === 'number' && Number.isFinite(record.intensity)
      ? Math.min(2, Math.max(0, record.intensity))
      : DEFAULT_PREFERENCES.intensity
  return { style, intensity }
}

export function loadPreferences(): Preferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_PREFERENCES
    return parsePreferences(JSON.parse(raw))
  } catch {
    return DEFAULT_PREFERENCES
  }
}

export function savePreferences(preferences: Preferences): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences))
  } catch {
    // Storage can be unavailable (private mode, quota); preferences still live in memory.
  }
}
