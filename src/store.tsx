import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { askForPersistentStorage, loadAll, write } from './db'
import type { ParsedItem } from './parse'
import type { Item, Tote } from './types'

export interface ToteDraft {
  number: number
  name: string
  location: string
  color: string
}

interface Toast {
  id: number
  text: string
  undo?: () => Promise<void>
}

interface Store {
  totes: Tote[]
  items: Item[]
  toast: Toast | null
  dismissToast: () => void
  addTote: (d: ToteDraft) => Promise<Tote | null>
  updateTote: (id: string, d: ToteDraft) => Promise<boolean>
  removeTote: (id: string) => Promise<boolean>
  addItems: (toteId: string, list: ParsedItem[]) => Promise<boolean>
  updateItem: (id: string, change: Partial<Omit<Item, 'id'>>) => Promise<boolean>
  removeItem: (id: string) => Promise<boolean>
}

const Ctx = createContext<Store | null>(null)
export const useStore = () => useContext(Ctx)!

const TOAST_MS = 8000

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<{ totes: Tote[]; items: Item[] } | null>(null)
  const [failed, setFailed] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const latest = useRef(data)
  latest.current = data

  const reload = useCallback(async () => {
    const fresh = await loadAll()
    fresh.totes.sort((a, b) => a.number - b.number)
    setData(fresh)
  }, [])

  useEffect(() => {
    reload().catch(() => setFailed(true))
    askForPersistentStorage()
    // Pick up changes made in another tab.
    const onShow = () => document.visibilityState === 'visible' && reload().catch(() => {})
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  }, [reload])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), TOAST_MS)
    return () => clearTimeout(t)
  }, [toast])

  const actions = useMemo(() => {
    const show = (text: string, undo?: () => Promise<void>) =>
      setToast({ id: Date.now() + Math.random(), text, undo })

    /** Save first, then refresh the screen from what was really saved. */
    const save = async (change: Parameters<typeof write>[0]) => {
      try {
        await write(change)
        await reload()
        return true
      } catch (e) {
        const full = e instanceof DOMException && e.name === 'QuotaExceededError'
        show(full ? 'Not saved: your phone is out of space.' : 'That didn’t save. Please try again.')
        return false
      }
    }
    const undoable = (change: Parameters<typeof write>[0]) => async () => {
      if (await save(change)) setToast(null)
    }
    const findTote = (id: string) => latest.current?.totes.find((t) => t.id === id)
    const findItem = (id: string) => latest.current?.items.find((i) => i.id === id)

    return {
      dismissToast: () => setToast(null),

      async addTote(d: ToteDraft) {
        const now = Date.now()
        const tote: Tote = { ...d, id: crypto.randomUUID(), createdAt: now, updatedAt: now }
        if (!(await save({ putTotes: [tote] }))) return null
        setToast(null)
        return tote
      },
      async updateTote(id: string, d: ToteDraft) {
        const old = findTote(id)
        if (!old || !(await save({ putTotes: [{ ...old, ...d, updatedAt: Date.now() }] }))) return false
        setToast(null)
        return true
      },
      async removeTote(id: string) {
        const tote = findTote(id)
        if (!tote) return false
        const items = latest.current!.items.filter((i) => i.toteId === id)
        const ok = await save({ deleteTotes: [id], deleteItems: items.map((i) => i.id) })
        if (ok) show(`Tote ${tote.number} deleted`, undoable({ putTotes: [tote], putItems: items }))
        return ok
      },
      async addItems(toteId: string, list: ParsedItem[]) {
        const now = Date.now()
        const items = list.map((p, n): Item => ({
          id: crypto.randomUUID(), toteId, name: p.name, quantity: p.quantity,
          notes: '', takenOut: false, createdAt: now + n, updatedAt: now,
        }))
        const ok = await save({ putItems: items })
        if (ok) {
          show(
            items.length === 1 ? `Added ${items[0].name}` : `Added ${items.length} items`,
            undoable({ deleteItems: items.map((i) => i.id) }),
          )
        }
        return ok
      },
      async updateItem(id: string, change: Partial<Omit<Item, 'id'>>) {
        const old = findItem(id)
        if (!old) return false
        const ok = await save({ putItems: [{ ...old, ...change, updatedAt: Date.now() }] })
        if (ok && change.toteId && change.toteId !== old.toteId) {
          show(`Moved to tote ${findTote(change.toteId)?.number}`, undoable({ putItems: [old] }))
        }
        return ok
      },
      async removeItem(id: string) {
        const old = findItem(id)
        if (!old) return false
        const ok = await save({ deleteItems: [id] })
        if (ok) show(`Removed ${old.name}`, undoable({ putItems: [old] }))
        return ok
      },
    }
  }, [reload])

  if (failed) {
    return (
      <main className="fatal">
        <h1>Tote Finder can’t open its saved data</h1>
        <p>Nothing has been deleted. Close the app completely and open it again.</p>
        <p>If you’re using a Private Browsing tab, switch to a normal one.</p>
        <button className="btn primary" onClick={() => window.location.reload()}>Try again</button>
      </main>
    )
  }
  if (!data) return null
  return <Ctx.Provider value={{ ...data, toast, ...actions }}>{children}</Ctx.Provider>
}
