import { extractPaletteFromPixels } from './extract'
import type { PaletteDefinition } from './extract'

const paletteCache = new Map<string, PaletteDefinition>()
const MAX_CACHE_ENTRIES = 32
const SAMPLE_SIZE = 48

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.decoding = 'async'
    image.referrerPolicy = 'no-referrer'
    image.onload = () => {
      if (image.naturalWidth > 0 && image.naturalHeight > 0) resolve(image)
      else reject(new Error('Album art was empty.'))
    }
    image.onerror = () => reject(new Error('Album art could not be loaded.'))
    image.src = url
  })
}

/**
 * Load album artwork, downscale it to a tiny sample canvas, and extract its
 * dominant palette. Returns null when the image (or pixel access) fails so
 * callers can fall back gracefully. Browser-only.
 */
export async function extractPaletteFromImageUrl(url: string): Promise<PaletteDefinition | null> {
  const cached = paletteCache.get(url)
  if (cached) return cached

  try {
    const image = await loadImage(url)
    const canvas = document.createElement('canvas')
    canvas.width = SAMPLE_SIZE
    canvas.height = SAMPLE_SIZE
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return null

    context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
    const imageData = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
    const palette = extractPaletteFromPixels(imageData.data, SAMPLE_SIZE, SAMPLE_SIZE)

    if (paletteCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = paletteCache.keys().next().value
      if (oldest !== undefined) paletteCache.delete(oldest)
    }
    paletteCache.set(url, palette)
    return palette
  } catch {
    return null
  }
}
