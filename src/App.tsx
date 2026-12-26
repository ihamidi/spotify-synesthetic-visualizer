import type { CSSProperties } from 'react'

const BAR_COUNT = 24
const STACK = ['React 19', 'Vite 6', 'TypeScript 5.9'] as const

const bars = Array.from({ length: BAR_COUNT }, (_, index) => {
  const style = {
    '--i': index,
    height: `${22 + ((index * 29) % 58)}px`,
    animationDelay: `${(index % 7) * -0.12}s`,
    animationDuration: `${0.8 + (index % 5) * 0.09}s`,
  } as CSSProperties

  return <span key={index} style={style} />
})

export default function App() {
  return (
    <main className="shell">
      <div className="aurora" aria-hidden="true" />
      <section className="hero" aria-labelledby="app-title">
        <p className="eyebrow">Milestone 01 &middot; Project initialized</p>
        <h1 id="app-title">
          Spotify <span className="accent">Synesthetic</span> Visualizer
        </h1>
        <p className="lede">
          See what you hear. The foundation is in place for turning Spotify
          playback into a reactive light show.
        </p>
        <div className="equalizer" aria-hidden="true">
          {bars}
        </div>
        <ul className="stack" aria-label="Project foundation">
          {STACK.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p className="footnote">Ready for feature development.</p>
      </section>
    </main>
  )
}
