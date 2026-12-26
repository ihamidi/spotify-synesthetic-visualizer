import type { CSSProperties } from 'react'
import type { VisualStyle } from '../visualizer/types'
import { GeometryIcon, LiquidIcon, ParticlesIcon } from './icons'

interface VisualControlsProps {
  style: VisualStyle
  onStyleChange: (style: VisualStyle) => void
  intensity: number
  onIntensityChange: (intensity: number) => void
}

const STYLE_OPTIONS: Array<{
  id: VisualStyle
  label: string
  shortcut: string
  blurb: string
  Icon: typeof LiquidIcon
}> = [
  { id: 'liquid', label: 'Liquid', shortcut: '1', blurb: 'Organic, bass-driven fluid', Icon: LiquidIcon },
  { id: 'geometry', label: 'Geometry', shortcut: '2', blurb: 'Beat-driven wireframe structures', Icon: GeometryIcon },
  { id: 'particles', label: 'Particles', shortcut: '3', blurb: '22,000 frequency-driven stars', Icon: ParticlesIcon },
]

/** Visual style selector and intensity slider. */
export function VisualControls({ style, onStyleChange, intensity, onIntensityChange }: VisualControlsProps) {
  const fillPercent = `${(intensity / 2) * 100}%`

  return (
    <section className="controls glass" aria-label="Visual controls">
      <div className="style-switcher" role="group" aria-label="Visual style">
        {STYLE_OPTIONS.map(({ id, label, shortcut, blurb, Icon }) => {
          const active = style === id
          return (
            <button
              key={id}
              type="button"
              className={`style-btn${active ? ' is-active' : ''}`}
              aria-pressed={active}
              title={`${blurb} (press ${shortcut})`}
              onClick={() => onStyleChange(id)}
            >
              <Icon size={17} />
              <span className="style-btn__label">{label}</span>
              <kbd className="style-btn__key" aria-hidden="true">
                {shortcut}
              </kbd>
            </button>
          )
        })}
      </div>

      <div className="intensity">
        <label className="intensity__head" htmlFor="intensity-range">
          <span>Intensity</span>
          <output htmlFor="intensity-range">{Math.round(intensity * 100)}%</output>
        </label>
        <input
          id="intensity-range"
          className="intensity__range"
          type="range"
          min={0}
          max={2}
          step={0.01}
          value={intensity}
          aria-valuetext={`${Math.round(intensity * 100)} percent`}
          onChange={(event) => onIntensityChange(Number(event.target.value))}
          style={{ '--fill': fillPercent } as CSSProperties}
        />
      </div>
    </section>
  )
}
