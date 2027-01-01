import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { askForPersistentStorage, getPhotos, loadAll, removeParked, setMeta, write, type Change, type Data } from './db'
import { applyUpdate } from './offline'
import type { ParsedItem } from './parse'
import { shrink } from './photos'
import type { Item, NewPhoto, Photo, Tote } from './types'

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

interface Store extends Data {
  toast: Toast | null
  dismissToast: () => void
  notify: (text: string) => void
  reload: () => Promise<void>
  snoozeBackup: (until: number) => Promise<void>
  addPhotos: (ownerId: string, files: File[], onProgress: (n: number) => void) => Promise<void>
  removePhoto: (id: string) => Promise<boolean>
  addPhotoItem: (toteId: string, name: string, photo: NewPhoto) => Promise<boolean>
  setCover: (toteId: string, photoId: string) => Promise<void>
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
  const [data, setData] = useState<Data | null>(null)
  const [failed, setFailed] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const latest = useRef(data)
  latest.current = data

  const reload = useCallback(async () => {
    setData(await loadAll())
  }, [])

  useEffect(() => {
    reload().then(removeParked).catch(() => setFailed(!latest.current))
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
    const save = async (change: Change) => {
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
    const undoable = (change: Change) => async () => {
      if (await save(change)) setToast(null)
    }
    const findTote = (id: string) => latest.current?.totes.find((t) => t.id === id)
    const findItem = (id: string) => latest.current?.items.find((i) => i.id === id)

    const photosOf = (ids: string[]) => latest.current!.photos.filter((p) => ids.includes(p.ownerId))
    /** Fetches pictures before they are deleted, so undo can put them back. */
    const keepForUndo = async (list: Photo[]): Promise<NewPhoto[] | null> => {
      try {
        return await getPhotos(list)
      } catch {
        show('That didn’t work. Please try again.')
        return null
      }
    }

    return {
      reload,
      dismissToast: () => setToast(null),
      notify: (text: string) => show(text),

      async snoozeBackup(until: number) {
        await setMeta('snoozeUntil', until).then(reload).catch(() => {})
      },
      async addPhotos(ownerId: string, files: File[], onProgress: (n: number) => void) {
        const added: string[] = []
        let unreadable = 0
        for (const [n, file] of files.entries()) {
          onProgress(n + 1)
          let photo: NewPhoto
          try {
            photo = await shrink(file, ownerId)
          } catch {
            unreadable++
            continue
          }
          if (!findTote(ownerId) && !findItem(ownerId)) return
          if (!(await save({ putPhotos: [photo] }))) return
          added.push(photo.photo.id)
        }
        const text = [
          added.length && (added.length === 1 ? 'Photo added' : `Added ${added.length} photos`),
          unreadable && `${unreadable === 1 ? 'One picture' : `${unreadable} pictures`} couldn’t be read`,
        ].filter(Boolean).join('. ')
        show(text, added.length ? undoable({ deletePhotos: added }) : undefined)
      },
      /** Saves a new item together with its photo. */
      async addPhotoItem(toteId: string, name: string, photo: NewPhoto) {
        if (!findTote(toteId)) return false
        const now = Date.now()
        const item: Item = {
          id: crypto.randomUUID(), toteId, name, quantity: 1, notes: '', takenOut: false, createdAt: now, updatedAt: now,
        }
        return save({ putItems: [item], putPhotos: [{ ...photo, photo: { ...photo.photo, ownerId: item.id } }] })
      },
      async setCover(toteId: string, photoId: string) {
        const old = findTote(toteId)
        if (!old) return
        if (await save({ putTotes: [{ ...old, cover: photoId, updatedAt: Date.now() }] })) show('Main photo changed')
      },
      async removePhoto(id: string) {
        const kept = await keepForUndo(latest.current!.photos.filter((p) => p.id === id))
        if (!kept) return false
        const ok = await save({ deletePhotos: [id] })
        if (ok) show('Photo deleted', undoable({ putPhotos: kept }))
        return ok
      },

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
        const photos = photosOf([id, ...items.map((i) => i.id)])
        const kept = await keepForUndo(photos)
        if (!kept) return false
        const ok = await save({
          deleteTotes: [id], deleteItems: items.map((i) => i.id), deletePhotos: photos.map((p) => p.id),
        })
        if (ok) show(`Tote ${tote.number} deleted`, undoable({ putTotes: [tote], putItems: items, putPhotos: kept }))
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
        const photos = photosOf([id])
        const kept = await keepForUndo(photos)
        if (!kept) return false
        const ok = await save({ deleteItems: [id], deletePhotos: photos.map((p) => p.id) })
        if (ok) show(`Removed ${old.name}`, undoable({ putItems: [old], putPhotos: kept }))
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
        <button className="btn primary" onClick={applyUpdate}>Try again</button>
      </main>
    )
  }
  if (!data) return null
  return <Ctx.Provider value={{ ...data, toast, ...actions }}>{children}</Ctx.Provider>
}
