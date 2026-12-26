export interface PaletteDefinition {
  /** Dominant vivid colour: main glow, UI highlight. */
  primary: string
  /** Second distinct accent hue. */
  secondary: string
  /** Third contrast hue for highlights and details. */
  accent: string
  /** Very dark, hue-tinted backdrop colour. */
  background: string
  /** Near-white tinted highlight. */
  highlight: string
}

export const DEFAULT_PALETTE: PaletteDefinition = {
  primary: '#1ed760',
  secondary: '#22d3ee',
  accent: '#f43f8e',
  background: '#060a12',
  highlight: '#eafff2',
}

interface Hsl {
  h: number
  s: number
  l: number
}

interface Rgb {
  r: number
  g: number
  b: number
}

const HUE_BUCKETS = 24
/** Minimum hue separation (fraction of the colour wheel) between selected accents. */
const SECONDARY_MIN_DISTANCE = 0.11
const ACCENT_MIN_DISTANCE = 0.1

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

function rgbToHsl(r: number, g: number, b: number): Hsl {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const delta = max - min
  if (delta === 0) return { h: 0, s: 0, l }

  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min)
  let h: number
  if (max === r) h = (g - b) / delta + (g < b ? 6 : 0)
  else if (max === g) h = (b - r) / delta + 2
  else h = (r - g) / delta + 4
  return { h: ((h % 6) + 6) % 6 / 6, s, l }
}

function hueToRgb(p: number, q: number, t: number): number {
  let value = t
  if (value < 0) value += 1
  if (value > 1) value -= 1
  if (value < 1 / 6) return p + (q - p) * 6 * value
  if (value < 1 / 2) return q
  if (value < 2 / 3) return p + (q - p) * (2 / 3 - value) * 6
  return p
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const hue = ((h % 1) + 1) % 1
  if (s === 0) return { r: l, g: l, b: l }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  return {
    r: hueToRgb(p, q, hue + 1 / 3),
    g: hueToRgb(p, q, hue),
    b: hueToRgb(p, q, hue - 1 / 3),
  }
}

function channelToHex(value: number): string {
  return Math.round(clamp(value, 0, 1) * 255)
    .toString(16)
    .padStart(2, '0')
}

export function rgbToHex(rgb: Rgb): string {
  return `#${channelToHex(rgb.r)}${channelToHex(rgb.g)}${channelToHex(rgb.b)}`
}

export function hslToHex(h: number, s: number, l: number): string {
  return rgbToHex(hslToRgb(h, s, l))
}

function hueDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 1
  return Math.min(diff, 1 - diff)
}

interface Bucket {
  weight: number
  r: number
  g: number
  b: number
}

interface DraftColor {
  h: number
  s: number
  l: number
  weight: number
}

/** Grade a role colour so visualizer output stays vivid and legible on dark backgrounds. */
function finaliseColor(color: DraftColor, minSaturation: number, minLightness: number, maxLightness: number): string {
  const s = clamp(Math.max(color.s, minSaturation), 0, 0.94)
  const l = clamp(color.l, minLightness, maxLightness)
  return hslToHex(color.h, s, l)
}

/**
 * Extract three vivid accent hues plus a dark backdrop from raw RGBA pixels.
 * Falls back to DEFAULT_PALETTE for essentially greyscale artwork.
 */
export function extractPaletteFromPixels(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): PaletteDefinition {
  const pixelCount = Math.min(width * height, Math.floor(data.length / 4))
  if (pixelCount <= 0) return DEFAULT_PALETTE

  const buckets: Bucket[] = Array.from({ length: HUE_BUCKETS }, () => ({
    weight: 0,
    r: 0,
    g: 0,
    b: 0,
  }))
  let chromaticWeight = 0
  let sampleCount = 0

  for (let index = 0; index < pixelCount; index += 1) {
    const offset = index * 4
    const alpha = data[offset + 3]
    if (alpha < 128) continue

    const r = data[offset] / 255
    const g = data[offset + 1] / 255
    const b = data[offset + 2] / 255
    const { h, s, l } = rgbToHsl(r, g, b)
    sampleCount += 1

    // Ignore near-black, near-white and washed-out pixels for accent selection.
    if (s < 0.18 || l < 0.1 || l > 0.94) continue

    // Favour saturated mid-tone pixels; penalties keep pastel and muddy colours from dominating.
    const weight = Math.pow(s, 1.6) * (0.35 + l) * (1 - Math.min(1, Math.abs(l - 0.56)) * 0.55)
    if (weight <= 0) continue

    const bucketIndex = Math.min(HUE_BUCKETS - 1, Math.floor(h * HUE_BUCKETS))
    const bucket = buckets[bucketIndex]
    bucket.weight += weight
    bucket.r += r * weight
    bucket.g += g * weight
    bucket.b += b * weight
    chromaticWeight += weight
  }

  // Not enough colour information (blank / black & white artwork): keep the house palette.
  if (chromaticWeight <= 0.0001 || sampleCount === 0) return DEFAULT_PALETTE

  const candidates: DraftColor[] = []
  for (const bucket of buckets) {
    if (bucket.weight <= 0) continue
    const avg = rgbToHsl(bucket.r / bucket.weight, bucket.g / bucket.weight, bucket.b / bucket.weight)
    candidates.push({ h: avg.h, s: avg.s, l: avg.l, weight: bucket.weight })
  }
  candidates.sort((a, b) => b.weight - a.weight)

  const topWeight = candidates[0].weight
  const meaningful = candidates.filter((candidate) => candidate.weight >= topWeight * 0.07)
  const pool = meaningful.length > 0 ? meaningful : [candidates[0]]

  const primaryDraft = pool[0]
  const primaryHsl: DraftColor = {
    h: primaryDraft.h,
    s: Math.max(primaryDraft.s * 1.12, 0.68),
    l: clamp(primaryDraft.l + 0.06, 0.5, 0.6),
    weight: primaryDraft.weight,
  }

  const secondaryDraft = pool.find(
    (candidate) => hueDistance(candidate.h, primaryHsl.h) >= SECONDARY_MIN_DISTANCE,
  )
  const secondaryHsl: DraftColor = secondaryDraft
    ? {
        h: secondaryDraft.h,
        s: Math.max(secondaryDraft.s * 1.12, 0.64),
        l: clamp(secondaryDraft.l + 0.08, 0.54, 0.66),
        weight: secondaryDraft.weight,
      }
    : {
        h: primaryHsl.h + 0.43,
        s: Math.max(primaryHsl.s * 0.95, 0.68),
        l: 0.6,
        weight: 0,
      }

  const accentDraft = pool.find(
    (candidate) =>
      hueDistance(candidate.h, primaryHsl.h) >= ACCENT_MIN_DISTANCE &&
      hueDistance(candidate.h, secondaryHsl.h) >= ACCENT_MIN_DISTANCE,
  )
  const accentHsl: DraftColor = accentDraft
    ? {
        h: accentDraft.h,
        s: Math.max(accentDraft.s * 1.18, 0.7),
        l: clamp(accentDraft.l + 0.08, 0.56, 0.68),
        weight: accentDraft.weight,
      }
    : {
        h: primaryHsl.h + 0.76,
        s: 0.84,
        l: 0.63,
        weight: 0,
      }

  // Guard against a derived accent landing on the same hue as a derived secondary.
  if (!accentDraft && hueDistance(accentHsl.h, secondaryHsl.h) < 0.12) {
    accentHsl.h = secondaryHsl.h + 0.45
  }

  return {
    primary: finaliseColor(primaryHsl, 0.66, 0.5, 0.62),
    secondary: finaliseColor(secondaryHsl, 0.62, 0.54, 0.68),
    accent: finaliseColor(accentHsl, 0.7, 0.56, 0.68),
    background: hslToHex(primaryHsl.h, clamp(primaryHsl.s * 0.55, 0.28, 0.5), 0.055),
    highlight: hslToHex(primaryHsl.h, 0.32, 0.93),
  }
}

/**
 * Deterministic vivid palette derived from a track/album id. Used while artwork
 * is loading, when artwork fails CORS, or when a track has no artwork.
 */
export function fallbackPaletteForSeed(seed: string): PaletteDefinition {
  let hash = 2166136261
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  const h = ((hash >>> 0) % 3600) / 3600

  return {
    primary: hslToHex(h, 0.78, 0.56),
    secondary: hslToHex(h + 0.42, 0.82, 0.62),
    accent: hslToHex(h + 0.74, 0.8, 0.64),
    background: hslToHex(h, 0.42, 0.055),
    highlight: hslToHex(h, 0.35, 0.93),
  }
}
