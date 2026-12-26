import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_PREFERENCES,
  isVisualStyle,
  parsePreferences,
  savePreferences,
  loadPreferences,
} from './preferences'

function createMemoryStorage(): Storage {
  const entries = new Map<string, string>()
  return {
    get length() {
      return entries.size
    },
    clear: () => entries.clear(),
    getItem: (key) => entries.get(key) ?? null,
    key: (index) => [...entries.keys()][index] ?? null,
    removeItem: (key) => {
      entries.delete(key)
    },
    setItem: (key, value) => {
      entries.set(key, String(value))
    },
  }
}

describe('isVisualStyle', () => {
  it('accepts only the three scene ids', () => {
    expect(isVisualStyle('liquid')).toBe(true)
    expect(isVisualStyle('geometry')).toBe(true)
    expect(isVisualStyle('particles')).toBe(true)
    expect(isVisualStyle('plasma')).toBe(false)
    expect(isVisualStyle(null)).toBe(false)
    expect(isVisualStyle(1)).toBe(false)
  })
})

describe('parsePreferences', () => {
  it('returns defaults for malformed input', () => {
    expect(parsePreferences(undefined)).toEqual(DEFAULT_PREFERENCES)
    expect(parsePreferences(null)).toEqual(DEFAULT_PREFERENCES)
    expect(parsePreferences('liquid')).toEqual(DEFAULT_PREFERENCES)
    expect(parsePreferences({})).toEqual(DEFAULT_PREFERENCES)
  })

  it('validates each field independently', () => {
    expect(parsePreferences({ style: 'geometry', intensity: 1.4 })).toEqual({
      style: 'geometry',
      intensity: 1.4,
    })
    expect(parsePreferences({ style: 'nope', intensity: 0.5 })).toEqual({
      style: 'liquid',
      intensity: 0.5,
    })
    expect(parsePreferences({ style: 'particles', intensity: 'loud' })).toEqual({
      style: 'particles',
      intensity: 1,
    })
  })

  it('clamps intensity to the slider range', () => {
    expect(parsePreferences({ style: 'liquid', intensity: -3 }).intensity).toBe(0)
    expect(parsePreferences({ style: 'liquid', intensity: 9 }).intensity).toBe(2)
    expect(parsePreferences({ style: 'liquid', intensity: Number.NaN }).intensity).toBe(1)
  })
})

describe('loadPreferences / savePreferences', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('round-trips through localStorage', () => {
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES)
    savePreferences({ style: 'particles', intensity: 1.25 })
    expect(loadPreferences()).toEqual({ style: 'particles', intensity: 1.25 })
  })

  it('falls back when the stored value is corrupt', () => {
    localStorage.setItem('ssv.preferences.v1', '{not json')
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES)
  })

  it('survives storage that throws', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    })
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES)
    expect(() => savePreferences(DEFAULT_PREFERENCES)).not.toThrow()
  })
})
