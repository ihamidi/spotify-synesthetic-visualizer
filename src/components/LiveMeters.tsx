import { useEffect, useRef } from 'react'
import { useAudioCapture } from '../providers/audio-context'

const METERS = [
  { key: 'bass', label: 'Bass' },
  { key: 'mid', label: 'Mid' },
  { key: 'treble', label: 'Treble' },
  { key: 'energy', label: 'Energy' },
] as const

/**
 * Live band meters. Values are painted straight to the DOM inside a rAF loop
 * so 60 fps meter updates never trigger React renders.
 */
export function LiveMeters() {
  const { status, getFrame } = useAudioCapture()
  const fillRefs = useRef<Array<HTMLSpanElement | null>>([])
  const live = status === 'live'

  useEffect(() => {
    if (!live) return
    const fills = fillRefs.current
    let frameId = 0
    const paint = () => {
      const frame = getFrame()
      const values = [frame.bass, frame.mid, frame.treble, frame.energy]
      for (let index = 0; index < values.length; index += 1) {
        const fill = fills[index]
        if (fill) {
          const clamped = Math.min(1, Math.max(0, values[index]))
          fill.style.transform = `scaleX(${clamped.toFixed(3)})`
        }
      }
      frameId = requestAnimationFrame(paint)
    }
    frameId = requestAnimationFrame(paint)
    return () => {
      cancelAnimationFrame(frameId)
      for (const fill of fills) {
        if (fill) fill.style.transform = 'scaleX(0)'
      }
    }
  }, [live, getFrame])

  return (
    <div
      className={`meters${live ? ' is-live' : ''}`}
      role="img"
      aria-label={live ? 'Live bass, mid, treble and energy meters' : 'Audio meters idle'}
    >
      {METERS.map((meter, index) => (
        <div className="meter" key={meter.key}>
          <span className="meter__label">{meter.label}</span>
          <span className="meter__track">
            <span
              className="meter__fill"
              ref={(node) => {
                fillRefs.current[index] = node
              }}
            />
          </span>
        </div>
      ))}
    </div>
  )
}
