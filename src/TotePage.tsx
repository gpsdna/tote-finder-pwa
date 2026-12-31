import { useMemo, useState } from 'react'
import { parseItems } from './parse'
import { go } from './router'
import { useStore } from './store'
import type { Item, Tote } from './types'
import { Bin, Header, plural, Switch } from './ui'

export function TotePage({ tote }: { tote: Tote }) {
  const { items, addItems } = useStore()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const inside = useMemo(
    () => items.filter((i) => i.toteId === tote.id).sort((a, b) => a.name.localeCompare(b.name)),
    [items, tote.id],
  )
  const parsed = parseItems(text)
  const out = inside.filter((i) => i.takenOut).length

  return (
    <>
      <Header
        title={`Tote ${tote.number}`}
        fallback=""
        action={<button className="bar-btn" onClick={() => go(`tote/${tote.id}/edit`)}>Edit</button>}
      />
      <main>
        <section className="tote-top">
          <Bin tote={tote} />
          <div>
            <h2>{tote.name || `Tote ${tote.number}`}</h2>
            <p>{tote.location || 'No location yet'}</p>
            <p>{inside.length ? plural(inside.length, 'item') : 'Empty'}{out > 0 && `, ${out} taken out`}</p>
          </div>
        </section>

        <form
          className="add"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!parsed.length || busy) return
            setBusy(true)
            if (await addItems(tote.id, parsed)) setText('')
            setBusy(false)
          }}
        >
          <label htmlFor="add-items">Add items</label>
          <textarea
            id="add-items"
            rows={inside.length ? 2 : 3}
            placeholder={'tape x3, scissors, string lights'}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {(!inside.length || text) && <p className="hint">Separate with commas or new lines. “tape x3” means three.</p>}
          <button className="btn primary" disabled={!parsed.length || busy}>
            {parsed.length ? `Add ${plural(parsed.length, 'item')}` : 'Add items'}
          </button>
        </form>

        {inside.length > 0 && (
          <ul className="items">
            {inside.map((i) => <ItemRow key={i.id} item={i} />)}
          </ul>
        )}
      </main>
    </>
  )
}

function ItemRow({ item }: { item: Item }) {
  const { updateItem } = useStore()
  return (
    <li className={item.takenOut ? 'is-out' : ''}>
      <button className="item-main" onClick={() => go(`item/${item.id}`)} aria-label={`Edit ${item.name}`}>
        <strong>{item.name}{item.quantity > 1 && <em> ×{item.quantity}</em>}</strong>
        {item.notes && <span>{item.notes}</span>}
      </button>
      <Switch on={item.takenOut} label={`${item.name} taken out`} onChange={(takenOut) => updateItem(item.id, { takenOut })} />
    </li>
  )
}
