import { describe, expect, it } from 'vitest'
import {
  AUDIO_FFT_SIZE,
  SPECTRUM_BANDS,
  SpectralAnalyzer,
  createAudioFrame,
} from './analysis'

const SAMPLE_RATE = 48_000
const BIN_COUNT = AUDIO_FFT_SIZE / 2
const BIN_HZ = SAMPLE_RATE / AUDIO_FFT_SIZE
const FRAME_MS = 16

function makeSpectrum(fill: (hz: number, bin: number) => number): Uint8Array {
  const bytes = new Uint8Array(BIN_COUNT)
  for (let bin = 0; bin < BIN_COUNT; bin += 1) {
    const value = Math.round(fill(bin * BIN_HZ, bin))
    bytes[bin] = Math.min(255, Math.max(0, value))
  }
  return bytes
}

function makeTimeDomain(amplitude: number, frequency = 110): Float32Array {
  const samples = new Float32Array(AUDIO_FFT_SIZE)
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = amplitude * Math.sin((2 * Math.PI * frequency * index) / SAMPLE_RATE)
  }
  return samples
}

describe('SpectralAnalyzer', () => {
  it('creates a silent frame with 64 spectrum bands and FFT-sized bins', () => {
    const frame = createAudioFrame()
    expect(frame.active).toBe(false)
    expect(frame.spectrum).toHaveLength(SPECTRUM_BANDS)
    expect(frame.bins).toHaveLength(AUDIO_FFT_SIZE / 2)
    expect(frame.spectrum.every((value) => value === 0)).toBe(true)
  })

  it('extracts bass, midrange and treble levels from the matching frequency ranges', () => {
    const bassCase = new SpectralAnalyzer()
    const bassBytes = makeSpectrum((hz) => (hz >= 20 && hz <= 250 ? 230 : 0))
    let now = 0
    for (let index = 0; index < 45; index += 1) {
      bassCase.process(bassBytes, makeTimeDomain(0.3), SAMPLE_RATE, now)
      now += FRAME_MS
    }
    const bassFrame = bassCase.frame
    expect(bassFrame.active).toBe(true)
    expect(bassFrame.bass).toBeGreaterThan(0.75)
    expect(bassFrame.mid).toBeLessThan(0.05)
    expect(bassFrame.treble).toBeLessThan(0.02)

    const midCase = new SpectralAnalyzer()
    const midBytes = makeSpectrum((hz) => (hz >= 400 && hz <= 1600 ? 230 : 0))
    now = 0
    for (let index = 0; index < 45; index += 1) {
      midCase.process(midBytes, makeTimeDomain(0.3), SAMPLE_RATE, now)
      now += FRAME_MS
    }
    expect(midCase.frame.mid).toBeGreaterThan(0.7)
    expect(midCase.frame.bass).toBeLessThan(0.05)
    expect(midCase.frame.treble).toBeLessThan(0.05)

    const trebleCase = new SpectralAnalyzer()
    const trebleBytes = makeSpectrum((hz) => (hz >= 3000 && hz <= 12_000 ? 230 : 0))
    now = 0
    for (let index = 0; index < 45; index += 1) {
      trebleCase.process(trebleBytes, makeTimeDomain(0.3), SAMPLE_RATE, now)
      now += FRAME_MS
    }
    expect(trebleCase.frame.treble).toBeGreaterThan(0.65)
    expect(trebleCase.frame.bass).toBeLessThan(0.05)
    expect(trebleCase.frame.mid).toBeLessThan(0.05)
  })

  it('maps a low-frequency tone into the low spectrum bands and exposes raw bins', () => {
    const analyzer = new SpectralAnalyzer()
    const bytes = makeSpectrum((hz) => (hz >= 20 && hz <= 100 ? 240 : 4))
    let now = 0
    for (let index = 0; index < 40; index += 1) {
      analyzer.process(bytes, makeTimeDomain(0.3), SAMPLE_RATE, now)
      now += FRAME_MS
    }
    const frame = analyzer.frame
    expect(frame.bins[5]).toBe(bytes[5])
    const lowAverage = frame.spectrum.slice(0, 8).reduce((sum, value) => sum + value, 0) / 8
    const highAverage = frame.spectrum.slice(40).reduce((sum, value) => sum + value, 0) / 24
    expect(lowAverage).toBeGreaterThan(0.4)
    expect(highAverage).toBeLessThan(0.02)
  })

  it('derives overall energy from time-domain RMS', () => {
    const analyzer = new SpectralAnalyzer()
    const bytes = makeSpectrum((hz) => (hz >= 100 && hz <= 2000 ? 180 : 20))
    let now = 0
    for (let index = 0; index < 40; index += 1) {
      analyzer.process(bytes, makeTimeDomain(0), SAMPLE_RATE, now)
      now += FRAME_MS
    }
    expect(analyzer.frame.energy).toBeLessThan(0.02)

    const loud = new SpectralAnalyzer()
    now = 0
    for (let index = 0; index < 40; index += 1) {
      loud.process(bytes, makeTimeDomain(0.55), SAMPLE_RATE, now)
      now += FRAME_MS
    }
    expect(loud.frame.energy).toBeGreaterThan(0.6)
    expect(loud.frame.energy).toBeLessThanOrEqual(1)
  })

  it('detects a spectral-flux transient as a beat and decays its envelopes', () => {
    const analyzer = new SpectralAnalyzer()
    const quiet = makeSpectrum((hz) => (hz < 400 ? 70 : hz < 2000 ? 45 : 20))
    const loud = makeSpectrum((hz) => (hz < 400 ? 235 : hz < 2000 ? 180 : 50))
    const time = makeTimeDomain(0.4)

    let now = 0
    for (let index = 0; index < 16; index += 1) {
      const frame = analyzer.process(quiet, time, SAMPLE_RATE, now)
      expect(frame.beat).toBe(0)
      now += FRAME_MS
    }

    const spike = analyzer.process(loud, time, SAMPLE_RATE, now)
    expect(spike.beat).toBe(1)
    expect(spike.beatPulse).toBe(1)
    expect(spike.beatCount).toBe(1)
    expect(spike.peak).toBeGreaterThanOrEqual(0.55)
    // `spike` is the analyzer's live frame object, so snapshot values before the next frame.
    const spikePeak = spike.peak
    now += FRAME_MS

    const afterOne = analyzer.process(loud, time, SAMPLE_RATE, now)
    expect(afterOne.beat).toBe(0)
    expect(afterOne.beatPulse).toBeGreaterThan(0.8)
    expect(afterOne.beatPulse).toBeLessThan(1)
    expect(afterOne.peak).toBeLessThan(spikePeak)
    now += FRAME_MS

    let last = afterOne
    for (let index = 0; index < 24; index += 1) {
      last = analyzer.process(loud, time, SAMPLE_RATE, now)
      now += FRAME_MS
    }
    expect(last.beat).toBe(0)
    expect(last.beatPulse).toBeLessThan(0.25)
    expect(last.peak).toBeLessThan(0.25)
    expect(last.beatCount).toBe(1)
  })

  it('ignores new transients inside the beat refractory window', () => {
    const analyzer = new SpectralAnalyzer()
    const quiet = makeSpectrum((hz) => (hz < 400 ? 60 : 15))
    const loud = makeSpectrum((hz) => (hz < 400 ? 235 : hz < 2000 ? 170 : 40))
    const time = makeTimeDomain(0.4)

    let now = 0
    for (let index = 0; index < 16; index += 1) {
      analyzer.process(quiet, time, SAMPLE_RATE, now)
      now += FRAME_MS
    }

    expect(analyzer.process(loud, time, SAMPLE_RATE, now).beat).toBe(1)
    const firstBeatAt = now
    now += FRAME_MS

    // A second spike only 32ms later must not register as a beat.
    analyzer.process(quiet, time, SAMPLE_RATE, now)
    now += FRAME_MS
    expect(analyzer.process(loud, time, SAMPLE_RATE, now).beat).toBe(0)
    now += FRAME_MS

    // After the 160ms refractory period another spike is a valid beat.
    analyzer.process(quiet, time, SAMPLE_RATE, now)
    now = firstBeatAt + 176
    expect(analyzer.process(loud, time, SAMPLE_RATE, now).beat).toBe(1)
    expect(analyzer.frame.beatCount).toBe(2)
  })

  it('stays silent with zero input and resets completely', () => {
    const analyzer = new SpectralAnalyzer()
    const silence = new Uint8Array(BIN_COUNT)
    const zeroTime = new Float32Array(AUDIO_FFT_SIZE)
    let now = 0
    for (let index = 0; index < 30; index += 1) {
      analyzer.process(silence, zeroTime, SAMPLE_RATE, now)
      now += FRAME_MS
    }
    expect(analyzer.frame.bass).toBe(0)
    expect(analyzer.frame.mid).toBe(0)
    expect(analyzer.frame.treble).toBe(0)
    expect(analyzer.frame.energy).toBe(0)
    expect(analyzer.frame.beat).toBe(0)
    expect(analyzer.frame.peak).toBe(0)

    analyzer.reset()
    expect(analyzer.frame.active).toBe(false)
    expect(analyzer.frame.beatCount).toBe(0)
    expect(Array.from(analyzer.frame.spectrum)).toEqual(new Array(SPECTRUM_BANDS).fill(0))
  })
})
