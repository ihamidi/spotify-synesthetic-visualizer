import { useEffect, useMemo, useState } from 'react'
import { DEFAULT_PALETTE, fallbackPaletteForSeed } from '../lib/palette/extract'
import type { PaletteDefinition } from '../lib/palette/extract'
import { extractPaletteFromImageUrl } from '../lib/palette/load'
import type { NowPlaying } from '../lib/spotify/types'

interface ResolvedPalette {
  key: string
  palette: PaletteDefinition
}

/**
 * Derive the visualizer palette for the current track. While the artwork is
 * being sampled (or when it cannot be read) a deterministic seed palette is
 * used, so every track still gets a distinct identity.
 */
export function useAlbumPalette(nowPlaying: NowPlaying | null): PaletteDefinition {
  const artUrl = nowPlaying?.albumArtUrl ?? null
  const seed = nowPlaying?.trackId ?? artUrl ?? ''
  const key = artUrl ? `${seed}|${artUrl}` : ''

  const fallback = useMemo<PaletteDefinition>(
    () => (seed ? fallbackPaletteForSeed(seed) : DEFAULT_PALETTE),
    [seed],
  )

  const [resolved, setResolved] = useState<ResolvedPalette | null>(null)

  useEffect(() => {
    if (!artUrl || !key) return
    let cancelled = false
    void extractPaletteFromImageUrl(artUrl).then((extracted) => {
      if (cancelled) return
      if (extracted) setResolved({ key, palette: extracted })
    })
    return () => {
      cancelled = true
    }
  }, [artUrl, key])

  if (resolved && resolved.key === key && key) return resolved.palette
  return fallback
}
