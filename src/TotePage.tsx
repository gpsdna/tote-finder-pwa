import { useMemo, useState } from 'react'
import { parseItems } from './parse'
import { AddFromPhoto } from './AddFromPhoto'
import { AddPhotoButton, PhotoStrip, Thumb, Viewer } from './PhotoParts'
import { go } from './router'
import { useStore } from './store'
import type { Item, Tote } from './types'
import { Header, Icon, plural, Switch, ToteFace } from './ui'

export function TotePage({ tote }: { tote: Tote }) {
  const { items, addItems } = useStore()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState(false)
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
        action={<button className="round" aria-label="Edit tote" onClick={() => go(`tote/${tote.id}/edit`)}><Icon name="edit" /></button>}
      />
      <main>
        <section className="tote-top">
          <ToteFace tote={tote} large />
          <h2>{tote.name || `Tote ${tote.number}`}</h2>
          <p>{tote.location || 'No location yet'}</p>
        </section>

        <PhotoStrip ownerId={tote.id} of={`tote ${tote.number}`} />

        <div className="list-head">
          <h2>{inside.length ? plural(inside.length, 'item') : 'What’s inside?'}{out > 0 && <small> {out} taken out</small>}</h2>
        </div>
        <div className="add-ways">
          <AddFromPhoto toteId={tote.id} primary={!adding && inside.length > 0} />
          {inside.length > 0 && (
            <button className="btn quiet" aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? 'Close list' : 'Type a list'}</button>
          )}
        </div>

        {(adding || !inside.length) && (
          <form
            className="add"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!parsed.length || busy) return
              setBusy(true)
              if (await addItems(tote.id, parsed)) {
                setText('')
                setAdding(false)
              }
              setBusy(false)
            }}
          >
            <label htmlFor="add-items">Add items</label>
            <textarea
              id="add-items"
              rows={3}
              autoFocus={adding}
              placeholder={'tape x3, scissors, string lights'}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <p className="hint">Separate with commas or new lines. “tape x3” means three.</p>
            <button className="btn primary" disabled={!parsed.length || busy}>
              {parsed.length ? `Add ${plural(parsed.length, 'item')}` : 'Add items'}
            </button>
          </form>
        )}

        {inside.length > 0 && (
          <ul className="items">
            {inside.map((i) => <ItemRow key={i.id} item={i} />)}
          </ul>
        )}
        <button className="link tote-label" onClick={() => go(`labels/${tote.id}`)}>Print this tote’s label</button>
      </main>
    </>
  )
}

function ItemRow({ item }: { item: Item }) {
  const { updateItem, photos } = useStore()
  const mine = photos.filter((p) => p.ownerId === item.id)
  const [open, setOpen] = useState(false)
  return (
    <li className={item.takenOut ? 'is-out' : ''}>
      {mine.length ? (
        <button className="item-photo" aria-label={`Open photo of ${item.name}`} onClick={() => setOpen(true)}><Thumb photo={mine[0]} /></button>
      ) : (
        <AddPhotoButton ownerId={item.id} label={`Add a photo of ${item.name}`} />
      )}
      {open && mine.length > 0 && <Viewer photos={mine} start={mine[0].id} of={item.name} onClose={() => setOpen(false)} />}
      <button className="item-main" onClick={() => go(`item/${item.id}`)} aria-label={`Edit ${item.name}`}>
        <strong>{item.name}{item.quantity > 1 && <em>×{item.quantity}</em>}</strong>
        {item.notes && <span>{item.notes}</span>}
      </button>
      <Switch on={item.takenOut} label={`${item.name} taken out`} onChange={(takenOut) => updateItem(item.id, { takenOut })} />
    </li>
  )
}
