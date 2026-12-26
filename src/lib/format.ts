export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/** Format milliseconds as m:ss (or h:mm:ss for long items). */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0:00'
  const totalSeconds = Math.floor(ms / 1000)
  const seconds = totalSeconds % 60
  const minutes = Math.floor(totalSeconds / 60) % 60
  const hours = Math.floor(totalSeconds / 3600)
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

/** Join artist names with commas, using an ampersand for the final pair. */
export function formatArtists(artists: string[]): string {
  if (artists.length === 0) return ''
  if (artists.length === 1) return artists[0]
  if (artists.length === 2) return `${artists[0]} & ${artists[1]}`
  return `${artists.slice(0, -1).join(', ')} & ${artists[artists.length - 1]}`
}

/** Convert a CSS hex colour (#rrggbb) into an "r g b" triplet for modern CSS colour-mix/rgb(). */
export function hexToRgbTriplet(hex: string): string {
  const normalized = hex.replace('#', '')
  const full =
    normalized.length === 3
      ? normalized
          .split('')
          .map((char) => char + char)
          .join('')
      : normalized
  const value = Number.parseInt(full, 16)
  if (!Number.isFinite(value) || full.length !== 6) return '255 255 255'
  return `${(value >> 16) & 255} ${(value >> 8) & 255} ${value & 255}`
}
