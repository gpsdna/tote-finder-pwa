import { useMemo, useState } from 'react'
import { back, go } from './router'
import { useStore } from './store'
import { BIN_COLORS, binColor, type Tote } from './types'
import { Bin, Deco, Header, plural } from './ui'

export function ToteForm({ tote }: { tote?: Tote }) {
  const { totes, items, addTote, updateTote, removeTote } = useStore()
  const [number, setNumber] = useState(() =>
    String(tote?.number ?? totes.reduce((max, t) => Math.max(max, t.number), 0) + 1),
  )
  const [name, setName] = useState(tote?.name ?? '')
  const [location, setLocation] = useState(tote?.location ?? '')
  const [color, setColor] = useState(tote?.color ?? totes[totes.length - 1]?.color ?? BIN_COLORS[0].id)
  const [busy, setBusy] = useState(false)

  const places = useMemo(
    () => [...new Set(totes.map((t) => t.location).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [totes],
  )
  const n = Number(number)
  const taken = totes.find((t) => t.number === n && t.id !== tote?.id)
  const problem = !Number.isInteger(n) || n < 1
    ? 'Give this tote a number, 1 or higher.'
    : taken
      ? `Number ${n} is already used${taken.name ? ` by “${taken.name}”` : ''}. Pick another.`
      : ''
  const count = items.filter((i) => i.toteId === tote?.id).length

  return (
    <>
      <Header title={tote ? `Edit tote ${tote.number}` : 'New tote'} fallback={tote ? `tote/${tote.id}` : ''} />
      <main>
        <form
          className="form"
          onSubmit={async (e) => {
            e.preventDefault()
            if (problem || busy) return
            setBusy(true)
            const draft = { number: n, name: name.trim(), location: location.trim().replace(/\s*,\s*/g, ', '), color }
            if (tote) {
              if (await updateTote(tote.id, draft)) return back(`tote/${tote.id}`)
            } else {
              const made = await addTote(draft)
              if (made) return go(`tote/${made.id}`, true)
            }
            setBusy(false)
          }}
        >
          <div className={`face form-bin tint-${binColor(color).tint}`}><Deco n={n} /><Bin tote={{ number: n || 0, color }} /></div>

          <label htmlFor="number">Number</label>
          <input
            id="number" className="number" type="text" inputMode="numeric" autoComplete="off" maxLength={4}
            value={number} onChange={(e) => setNumber(e.target.value.replace(/\D/g, ''))}
            aria-invalid={!!problem} aria-describedby="number-problem"
          />
          <p id="number-problem" className="problem" role="alert">{problem}</p>

          <label htmlFor="name">Name <small>optional</small></label>
          <input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Camping gear" autoComplete="off" maxLength={80} />

          <label htmlFor="location">Location</label>
          <input
            id="location" value={location} onChange={(e) => setLocation(e.target.value)}
            placeholder="Garage, top shelf" autoComplete="off" maxLength={80} aria-describedby="location-hint"
          />
          <p id="location-hint" className="hint">Put the room first. You can filter by whatever comes before the comma.</p>
          {places.length > 0 && (
            <div className="chips wrap" role="group" aria-label="Places you’ve used">
              {places.map((p) => (
                <button type="button" key={p} className="chip" aria-pressed={p === location} onClick={() => setLocation(p)}>{p}</button>
              ))}
            </div>
          )}

          <fieldset>
            <legend>Color: {BIN_COLORS.find((c) => c.id === color)?.label}</legend>
            <div className="swatches">
              {BIN_COLORS.map((c) => (
                <label key={c.id}>
                  <input type="radio" name="color" value={c.id} checked={c.id === color} onChange={() => setColor(c.id)} aria-label={c.label} />
                  <span style={{ background: `linear-gradient(${c.lid} 32%, ${c.body} 32%)` }} />
                </label>
              ))}
            </div>
          </fieldset>

          <button className="btn primary" disabled={!!problem || busy}>{tote ? 'Save tote' : 'Add tote'}</button>
          {tote && (
            <button
              type="button" className="btn danger"
              onClick={async () => {
                if (await removeTote(tote.id)) go('', true)
              }}
            >
              Delete tote{count > 0 && ` and its ${plural(count, 'item')}`}
            </button>
          )}
        </form>
      </main>
    </>
  )
}
