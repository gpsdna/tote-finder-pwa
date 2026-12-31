import { useDeferredValue, useMemo } from 'react'
import { backupDue, SNOOZE_MS } from './backup'
import { Thumb } from './PhotoParts'
import { go } from './router'
import { answer, search, type Hit } from './search'
import { useStore } from './store'
import { areaOf, type Tote } from './types'
import { Bin, plural } from './ui'

interface Props {
  query: string
  setQuery: (q: string) => void
  area: string
  setArea: (a: string) => void
}

export function Home({ query, setQuery, area, setArea }: Props) {
  const store = useStore()
  const { totes } = store
  const searching = query.trim() !== ''

  return (
    <>
      <header className="home-head">
        <div className="home-title">
          <h1>Tote Finder</h1>
          <button className="bar-btn" onClick={() => go('backup')}>Backup</button>
        </div>
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault()
            ;(document.activeElement as HTMLElement | null)?.blur()
          }}
        >
          <input
            type="text"
            inputMode="search"
            enterKeyHint="search"
            aria-label="Do I have…?"
            placeholder="Do I have…?"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button type="button" className="clear" aria-label="Clear search" onClick={(e) => {
              setQuery('')
              e.currentTarget.form?.querySelector('input')?.focus()
            }}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
            </button>
          )}
        </form>
      </header>
      {!searching && backupDue(store) && (
        <aside className="reminder">
          <p><strong>Time for a backup.</strong> {store.lastBackup ? 'It’s been a month since the last one.' : 'You haven’t made one yet.'}</p>
          <div>
            <button className="btn primary" onClick={() => go('backup')}>Back up</button>
            <button className="btn quiet" onClick={() => store.snoozeBackup(Date.now() + SNOOZE_MS)}>Later</button>
          </div>
        </aside>
      )}
      {searching ? (
        <Results query={query} />
      ) : totes.length ? (
        <Totes area={area} setArea={setArea} />
      ) : (
        <main className="empty">
          <div className="empty-bin"><Bin tote={{ number: 1, color: 'black-yellow' }} /></div>
          <h2>Start with one tote</h2>
          <p>Give it a number, say where it lives, then list what’s inside.</p>
          <button className="btn primary" onClick={() => go('new')}>Add your first tote</button>
        </main>
      )}
    </>
  )
}

function Totes({ area, setArea }: Pick<Props, 'area' | 'setArea'>) {
  const { totes, items } = useStore()
  const areas = useMemo(() => {
    const seen = new Map<string, string>()
    for (const t of totes) {
      const a = areaOf(t.location)
      if (a && !seen.has(a.toLowerCase())) seen.set(a.toLowerCase(), a)
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b))
  }, [totes])
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const i of items) m.set(i.toteId, (m.get(i.toteId) ?? 0) + 1)
    return m
  }, [items])

  const active = areas.find((a) => a.toLowerCase() === area.toLowerCase()) ?? ''
  const shown = active ? totes.filter((t) => areaOf(t.location).toLowerCase() === active.toLowerCase()) : totes

  return (
    <main className="with-dock">
      {areas.length > 1 && (
        <div className="chips" role="group" aria-label="Filter by location">
          {['', ...areas].map((a) => (
            <button key={a} className="chip" aria-pressed={a === active} onClick={() => setArea(a)}>
              {a || 'All'}
            </button>
          ))}
        </div>
      )}
      <ul className="grid">
        {shown.map((t) => (
          <li key={t.id}>
            <ToteCard tote={t} count={counts.get(t.id) ?? 0} />
          </li>
        ))}
      </ul>
      <div className="dock">
        <button className="btn primary" onClick={() => go('new')}>Add a tote</button>
      </div>
    </main>
  )
}

function ToteCard({ tote, count }: { tote: Tote; count: number }) {
  const { photos, items } = useStore()
  // Photos of the whole tote first, then photos of single items.
  const peek = useMemo(() => {
    const inside = new Set(items.filter((i) => i.toteId === tote.id).map((i) => i.id))
    return [...photos.filter((p) => p.ownerId === tote.id), ...photos.filter((p) => inside.has(p.ownerId))].slice(0, 3)
  }, [photos, items, tote.id])
  return (
    <button className="tote-card" onClick={() => go(`tote/${tote.id}`)}>
      <Bin tote={tote} />
      <strong>{tote.name || `Tote ${tote.number}`}</strong>
      {tote.location && <span>{tote.location}</span>}
      <span>{count ? plural(count, 'item') : 'Empty'}</span>
      {peek.length > 0 && <div className="peek">{peek.map((p) => <Thumb key={p.id} photo={p} />)}</div>}
    </button>
  )
}

function Results({ query }: { query: string }) {
  const { totes, items } = useStore()
  const q = useDeferredValue(query)
  const result = useMemo(() => search(q, totes, items), [q, totes, items])
  const a = answer(result)
  return (
    <main className="results">
      <p className={`answer ${a.kind}`} aria-live="polite">{a.text}</p>
      <HitList hits={result.yes} />
      {result.yes.length > 0 && result.maybe.length > 0 && <h2>Close matches</h2>}
      <HitList hits={result.maybe} />
      {result.totes.length > 0 && (
        <>
          <h2>Matching totes</h2>
          <ul className="grid">
            {result.totes.map((t) => (
              <li key={t.id}>
                <ToteCard tote={t} count={items.filter((i) => i.toteId === t.id).length} />
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  )
}

function HitList({ hits }: { hits: Hit[] }) {
  const { photos } = useStore()
  if (!hits.length) return null
  return (
    <ul className="hits">
      {hits.map(({ item, tote }) => {
        const photo = photos.find((p) => p.ownerId === item.id)
        return <li key={item.id}>
          <button onClick={() => go(`tote/${tote.id}`)}>
            <Bin tote={tote} />
            <span className="hit-text">
              <strong>{item.name}{item.quantity > 1 && <em> ×{item.quantity}</em>}</strong>
              <span>Tote {tote.number}{tote.name && `, ${tote.name}`}</span>
              {tote.location && <span>{tote.location}</span>}
              {item.notes && <span className="note">{item.notes}</span>}
              {item.takenOut && <span className="out-tag">Taken out</span>}
            </span>
            {photo && <Thumb photo={photo} alt={`Photo of ${item.name}`} />}
          </button>
        </li>
      })}
    </ul>
  )
}
