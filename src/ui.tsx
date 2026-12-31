import type { ReactNode } from 'react'
import { back } from './router'
import { useStore } from './store'
import { binColor, type Tote } from './types'

export function Header({ title, fallback, action }: { title: string; fallback: string; action?: ReactNode }) {
  return (
    <header className="bar">
      <button className="bar-btn" onClick={() => back(fallback)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4 7 12l8 8" /></svg>
        Back
      </button>
      <h1>{title}</h1>
      <div className="bar-end">{action}</div>
    </header>
  )
}

/** A plastic bin with a masking-tape number. */
export function Bin({ tote }: { tote: Pick<Tote, 'number' | 'color'> }) {
  const c = binColor(tote.color)
  const digits = String(tote.number || '?').length
  return (
    <svg className="bin" viewBox="0 0 160 118" role="img" aria-label={`Tote ${tote.number}, ${c.label.toLowerCase()}`}>
      <path d="M12 24h136l-10 85a7 7 0 0 1-7 6H29a7 7 0 0 1-7-6Z" fill={c.body} />
      <path d="M12 24h136l-1.3 11H13.3Z" fill="#000" opacity=".2" />
      <g stroke="#000" strokeOpacity=".14" strokeWidth="4" strokeLinecap="round">
        <path d="m27 48 6 56M133 48l-6 56" />
      </g>
      <rect x="4" y="5" width="152" height="20" rx="6" fill={c.lid} />
      <path d="M10 10h140" stroke="#fff" strokeOpacity=".35" strokeWidth="3" strokeLinecap="round" />
      <rect x="1" y="15" width="13" height="22" rx="3.5" fill={c.lid} stroke="#000" strokeOpacity=".22" />
      <rect x="146" y="15" width="13" height="22" rx="3.5" fill={c.lid} stroke="#000" strokeOpacity=".22" />
      <g transform="rotate(-2.5 80 72)">
        <path
          d="m38 50 3-3h79l2 4-2 5 3 5-3 6 2 6-2 5 3 6-3 7 1 5H40l-3-5 3-5-3-6 3-6-2-6 3-6-4-6Z"
          fill="#f3e6bf"
        />
        <path d="M40 58h81M39 86h82" stroke="#cdb983" strokeOpacity=".45" strokeWidth="1.2" />
        <text x="80" y={digits > 3 ? 80 : 84} textAnchor="middle" className="tape-no" fontSize={digits > 3 ? 26 : digits > 2 ? 32 : 40}>
          {tote.number || '?'}
        </text>
      </g>
    </svg>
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
          {toast.undo ? (
            <button onClick={toast.undo}>Undo</button>
          ) : (
            <button onClick={dismissToast}>OK</button>
          )}
        </div>
      )}
    </div>
  )
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
