import type { ReactNode } from 'react'
import { Picture } from './PhotoParts'
import { back, go } from './router'
import { useStore } from './store'
import { binColor, coverOf, type Tote } from './types'

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>
}
const ICONS = {
  back: 'M19 12H5M11 6l-6 6 6 6',
  close: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM15.5 15.5 20 20',
  edit: 'M4 20h4L19 9l-4-4L4 16v4ZM13 7l4 4',
  totes: 'M3 5h18v4H3zM5 9l1.2 10h11.6L19 9M10 13h4',
  backup: 'M12 15V4M8 8l4-4 4 4M4 14v5h16v-5',
  camera: 'M4 7.5h3.2L9 5h6l1.8 2.5H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8.5a1 1 0 0 1 1-1ZM12 9.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z',
  star: 'm12 4 2.4 5.2 5.6.7-4.1 3.9 1.1 5.6L12 16.6l-5 2.8 1.1-5.6L4 9.9l5.6-.7L12 4Z',
}

export function Header({ title, fallback, action }: { title: string; fallback: string; action?: ReactNode }) {
  return (
    <header className="bar">
      <button className="round dashed" aria-label="Back" onClick={() => back(fallback)}><Icon name="back" /></button>
      <h1>{title}</h1>
      <div className="bar-end">{action}</div>
    </header>
  )
}

export function NavBar({ at }: { at: 'home' | 'backup' }) {
  return (
    <nav className="nav">
      <button aria-current={at === 'home' ? 'page' : undefined} onClick={() => at !== 'home' && go('')}><Icon name="totes" />Totes</button>
      <button className="nav-add" aria-label="Add a tote" onClick={() => go('new')}><Icon name="plus" /></button>
      <button aria-current={at === 'backup' ? 'page' : undefined} onClick={() => at !== 'backup' && go('backup')}><Icon name="backup" />Backup</button>
    </nav>
  )
}

/** Soft background shapes for the colored cards. */
const wave = (points: number, inner: number, soft: boolean) => {
  const steps = soft ? 120 : points * 2
  const xy = Array.from({ length: steps }, (_, i) => {
    const a = (i / steps) * Math.PI * 2
    const r = soft ? 50 * (inner + (1 - inner) * (0.5 + 0.5 * Math.cos(a * points))) : i % 2 ? 50 * inner : 50
    return `${(50 + r * Math.sin(a)).toFixed(1)} ${(50 - r * Math.cos(a)).toFixed(1)}`
  })
  return `M${xy.join('L')}Z`
}
const SHAPES = [wave(4, 0.62, true), wave(10, 0.66, false), wave(7, 0.72, true), wave(5, 0.55, true)]

export function Deco({ n = 0 }: { n?: number }) {
  const big = SHAPES[n % SHAPES.length]
  return (
    <svg className="deco" viewBox="0 0 130 110" aria-hidden="true">
      <path d={big} transform="translate(46 -14) rotate(12 50 50)" />
      <path d={big} transform="translate(6 58) scale(.42)" />
    </svg>
  )
}

const TAPE = 'm3 3 3-3h79l2 4-2 5 3 5-3 6 2 6-2 5 3 6-3 7 1 5H5l-3-5 3-5-3-6 3-6-2-6 3-6-4-6Z'
function TapeArt({ number }: { number: number }) {
  const digits = String(number || '?').length
  return (
    <>
      <path d={TAPE} fill="#f7ecc9" />
      <path d="M5 11h81M4 39h82" stroke="#cdb983" strokeOpacity=".4" strokeWidth="1.2" />
      <text x="45" y={digits > 3 ? 33 : 37} textAnchor="middle" className="tape-no" fontSize={digits > 3 ? 26 : digits > 2 ? 32 : 40}>
        {number || '?'}
      </text>
    </>
  )
}

/** A plastic bin with a masking-tape number. */
export function Bin({ tote }: { tote: Pick<Tote, 'number' | 'color'> }) {
  const c = binColor(tote.color)
  return (
    <svg className="bin" viewBox="0 0 160 118" role="img" aria-label={`Tote ${tote.number}, ${c.label.toLowerCase()}`}>
      <path d="M12 24h136l-10 85a7 7 0 0 1-7 6H29a7 7 0 0 1-7-6Z" fill={c.body} />
      <path d="M12 24h136l-1.3 11H13.3Z" fill="#000" opacity=".18" />
      <rect x="4" y="5" width="152" height="20" rx="8" fill={c.lid} />
      <rect x="1" y="15" width="13" height="22" rx="4" fill={c.lid} stroke="#000" strokeOpacity=".15" />
      <rect x="146" y="15" width="13" height="22" rx="4" fill={c.lid} stroke="#000" strokeOpacity=".15" />
      <g transform="rotate(-2.5 80 72) translate(35 47)"><TapeArt number={tote.number} /></g>
    </svg>
  )
}

/** The tote's main photo with its tape label, or the drawn bin when there's no photo. */
export function ToteFace({ tote, large }: { tote: Tote; large?: boolean }) {
  const { photos } = useStore()
  const cover = coverOf(tote, photos)
  const c = binColor(tote.color)
  if (!cover) {
    return (
      <span className={`face tint-${c.tint} ${large ? 'large' : ''}`}>
        <Deco n={tote.number} />
        <Bin tote={tote} />
      </span>
    )
  }
  return (
    <span className={`face has-photo ${large ? 'large' : ''}`}>
      <Picture photo={cover} full={large} />
      <svg className="tape" viewBox="-2 -2 94 54" role="img" aria-label={`Tote ${tote.number}, ${c.label.toLowerCase()}`}>
        <g transform="rotate(-2.5 45 25)"><TapeArt number={tote.number} /></g>
      </svg>
      <i className="dot" style={{ background: `linear-gradient(${c.lid} 45%, ${c.body} 45%)` }} />
    </span>
  )
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)}>
      <span className="track"><span className="knob" /></span>
      <span className="switch-text" aria-hidden="true">Taken out</span>
    </button>
  )
}

export function ToastBar() {
  const { toast, dismissToast } = useStore()
  return (
    <div className="toast-area" role="status">
      {toast && (
        <div className="toast" key={toast.id}>
          <span>{toast.text}</span>
          {toast.undo ? <button onClick={toast.undo}>Undo</button> : <button onClick={dismissToast}>OK</button>}
        </div>
      )}
    </div>
  )
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
