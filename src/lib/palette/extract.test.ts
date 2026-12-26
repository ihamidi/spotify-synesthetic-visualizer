import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PALETTE,
  extractPaletteFromPixels,
  fallbackPaletteForSeed,
  type PaletteDefinition,
} from './extract'

function makePixels(entries: Array<[number, number, number, number]>): Uint8ClampedArray {
  const total = entries.reduce((sum, [, , , count]) => sum + count, 0)
  const data = new Uint8ClampedArray(total * 4)
  let offset = 0
  for (const [r, g, b, count] of entries) {
    for (let index = 0; index < count; index += 1) {
      data[offset] = r
      data[offset + 1] = g
      data[offset + 2] = b
      data[offset + 3] = 255
      offset += 4
    }
  }
  return data
}

function hexToRgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex)
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
}

function expectValidPalette(palette: PaletteDefinition): void {
  for (const colour of Object.values(palette)) {
    expect(colour).toMatch(/^#[0-9a-f]{6}$/)
  }
}

describe('extractPaletteFromPixels', () => {
  it('picks distinct vivid accent colours from dominant artwork hues', () => {
    const pixels = makePixels([
      [225, 35, 70, 220], // crimson (dominant)
      [40, 90, 230, 100], // cobalt
      [30, 205, 125, 80], // emerald
      [20, 20, 24, 60], // dark neutral noise
    ])
    const palette = extractPaletteFromPixels(pixels, 46, 10)
    expectValidPalette(palette)

    const [pr, pg, pb] = hexToRgb(palette.primary)
    expect(pr).toBeGreaterThan(pg * 2)
    expect(pr).toBeGreaterThan(pb * 1.5)

    const [sr, sg, sb] = hexToRgb(palette.secondary)
    expect(sb).toBeGreaterThan(sr * 1.5)
    expect(sb).toBeGreaterThan(sg)

    const [ar, ag, ab] = hexToRgb(palette.accent)
    expect(ag).toBeGreaterThan(ar * 1.5)
    expect(ag).toBeGreaterThan(ab)

    expect(new Set([palette.primary, palette.secondary, palette.accent]).size).toBe(3)
    expect(luminance(palette.background)).toBeLessThan(0.1)
    expect(luminance(palette.highlight)).toBeGreaterThan(0.75)
  })

  it('synthesises secondary and accent hues for single-hue artwork', () => {
    const pixels = makePixels([
      [230, 60, 40, 300],
      [18, 14, 14, 40],
    ])
    const palette = extractPaletteFromPixels(pixels, 20, 17)
    expectValidPalette(palette)
    expect(palette.primary).not.toBe(DEFAULT_PALETTE.primary)
    expect(palette.secondary).not.toBe(palette.primary)
    expect(palette.accent).not.toBe(palette.primary)
    expect(palette.accent).not.toBe(palette.secondary)
    expect(luminance(palette.background)).toBeLessThan(0.1)
  })

  it('falls back to the default palette for greyscale artwork or empty data', () => {
    const greyscale = makePixels([
      [12, 12, 12, 50],
      [128, 128, 128, 80],
      [240, 240, 240, 30],
    ])
    expect(extractPaletteFromPixels(greyscale, 16, 10)).toEqual(DEFAULT_PALETTE)
    expect(extractPaletteFromPixels(new Uint8ClampedArray(0), 0, 0)).toEqual(DEFAULT_PALETTE)
  })

  it('ignores fully transparent pixels', () => {
    const transparentRed = new Uint8ClampedArray(4 * 40)
    for (let index = 0; index < 40; index += 1) {
      transparentRed[index * 4] = 255
      transparentRed[index * 4 + 3] = 0
    }
    expect(extractPaletteFromPixels(transparentRed, 10, 4)).toEqual(DEFAULT_PALETTE)
  })
})

describe('fallbackPaletteForSeed', () => {
  it('is deterministic per seed and produces distinct palettes for different tracks', () => {
    const first = fallbackPaletteForSeed('track-1')
    expect(fallbackPaletteForSeed('track-1')).toEqual(first)
    expectValidPalette(first)
    expect(luminance(first.background)).toBeLessThan(0.1)
    expect(new Set([first.primary, first.secondary, first.accent]).size).toBe(3)

    const second = fallbackPaletteForSeed('track-2')
    expect(second).not.toEqual(first)
  })
})
