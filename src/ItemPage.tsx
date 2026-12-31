import { useState } from 'react'
import { MAX_QUANTITY } from './parse'
import { PhotoStrip } from './PhotoParts'
import { back } from './router'
import { useStore } from './store'
import type { Item } from './types'
import { Header, Switch } from './ui'

export function ItemPage({ item }: { item: Item }) {
  const { totes, updateItem, removeItem } = useStore()
  const [name, setName] = useState(item.name)
  const [quantity, setQuantity] = useState(String(item.quantity))
  const [notes, setNotes] = useState(item.notes)
  const [toteId, setToteId] = useState(item.toteId)
  const [takenOut, setTakenOut] = useState(item.takenOut)
  const [busy, setBusy] = useState(false)
  const [home] = useState(`tote/${item.toteId}`)
  const q = Number(quantity) || 1
  const step = (by: number) => setQuantity(String(Math.min(MAX_QUANTITY, Math.max(1, q + by))))

  return (
    <>
      <Header title="Edit item" fallback={home} />
      <main>
        <PhotoStrip ownerId={item.id} of={item.name} />
        <form
          className="form"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!name.trim() || busy) return
            setBusy(true)
            const ok = await updateItem(item.id, {
              name: name.trim(), quantity: Math.max(1, q), notes: notes.trim(), toteId, takenOut,
            })
            if (ok) back(home)
            else setBusy(false)
          }}
        >
          <label htmlFor="item-name">Name</label>
          <input id="item-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" maxLength={200} />

          <label htmlFor="quantity">Quantity</label>
          <div className="stepper">
            <button type="button" aria-label="One fewer" disabled={q <= 1} onClick={() => step(-1)}>−</button>
            <input
              id="quantity" type="text" inputMode="numeric" autoComplete="off" maxLength={4}
              value={quantity} onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ''))}
            />
            <button type="button" aria-label="One more" onClick={() => step(1)}>+</button>
          </div>

          <label htmlFor="tote">Tote</label>
          <select id="tote" value={toteId} onChange={(e) => setToteId(e.target.value)}>
            {totes.map((t) => (
              <option key={t.id} value={t.id}>
                {[`Tote ${t.number}`, t.name, t.location && `(${t.location})`].filter(Boolean).join(' ')}
              </option>
            ))}
          </select>

          <label htmlFor="notes">Notes <small>optional</small></label>
          <textarea id="notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />

          <div className="out-line">
            <span>Is it out of the tote right now?</span>
            <Switch on={takenOut} onChange={setTakenOut} label="Taken out" />
          </div>

          <button className="btn primary" disabled={!name.trim() || busy}>
            {toteId !== item.toteId ? `Save and move to tote ${totes.find((t) => t.id === toteId)?.number}` : 'Save item'}
          </button>
          <button
            type="button" className="btn danger"
            onClick={async () => {
              if (await removeItem(item.id)) back(home)
            }}
          >
            Remove item
          </button>
        </form>
      </main>
    </>
  )
}
