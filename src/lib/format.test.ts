import { describe, expect, it } from 'vitest'
import { clamp, formatArtists, formatDuration, hexToRgbTriplet } from './format'

describe('formatDuration', () => {
  it('formats minutes and seconds', () => {
    expect(formatDuration(0)).toBe('0:00')
    expect(formatDuration(59_999)).toBe('0:59')
    expect(formatDuration(61_000)).toBe('1:01')
    expect(formatDuration(225_400)).toBe('3:45')
  })

  it('formats hour-long items', () => {
    expect(formatDuration(3_600_000)).toBe('1:00:00')
    expect(formatDuration(3_725_000)).toBe('1:02:05')
  })

  it('handles invalid and negative values', () => {
    expect(formatDuration(Number.NaN)).toBe('0:00')
    expect(formatDuration(-500)).toBe('0:00')
    expect(formatDuration(Number.POSITIVE_INFINITY)).toBe('0:00')
  })
})

describe('formatArtists', () => {
  it('joins names naturally', () => {
    expect(formatArtists([])).toBe('')
    expect(formatArtists(['Daft Punk'])).toBe('Daft Punk')
    expect(formatArtists(['Daft Punk', 'Pharrell Williams'])).toBe('Daft Punk & Pharrell Williams')
    expect(formatArtists(['A', 'B', 'C'])).toBe('A, B & C')
  })
})

describe('hexToRgbTriplet', () => {
  it('converts long and short hex values', () => {
    expect(hexToRgbTriplet('#1ed760')).toBe('30 215 96')
    expect(hexToRgbTriplet('000000')).toBe('0 0 0')
    expect(hexToRgbTriplet('#fff')).toBe('255 255 255')
  })

  it('falls back to white for malformed input', () => {
    expect(hexToRgbTriplet('nope')).toBe('255 255 255')
    expect(hexToRgbTriplet('#12')).toBe('255 255 255')
  })
})

describe('clamp', () => {
  it('clamps within a range', () => {
    expect(clamp(5, 0, 2)).toBe(2)
    expect(clamp(-1, 0, 2)).toBe(0)
    expect(clamp(1.5, 0, 2)).toBe(1.5)
  })
})
