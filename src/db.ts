import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Item, NewPhoto, Photo, Tote } from './types'

/*
 * SAVED DATA LIVES HERE. Rules for future changes:
 *  - Never rename DB_NAME and never delete or recreate a store.
 *  - To add something, raise DB_VERSION and add a new "if (oldVersion < N)" step
 *    below, leaving every earlier step exactly as it is.
 */
export const DB_NAME = 'tote-finder'
export const DB_VERSION = 2

interface Schema extends DBSchema {
  totes: { key: string; value: Tote; indexes: { number: number } }
  items: { key: string; value: Item; indexes: { toteId: string } }
  photos: { key: string; value: Photo; indexes: { ownerId: string } }
  fulls: { key: string; value: ArrayBuffer }
  thumbs: { key: string; value: ArrayBuffer }
  meta: { key: string; value: number }
}

let opening: Promise<IDBPDatabase<Schema>> | null = null

function db() {
  opening ??= openDB<Schema>(DB_NAME, DB_VERSION, {
    upgrade(d, oldVersion) {
      if (oldVersion < 1) {
        d.createObjectStore('totes', { keyPath: 'id' }).createIndex('number', 'number', { unique: true })
        d.createObjectStore('items', { keyPath: 'id' }).createIndex('toteId', 'toteId')
      }
      if (oldVersion < 2) {
        d.createObjectStore('photos', { keyPath: 'id' }).createIndex('ownerId', 'ownerId')
        d.createObjectStore('fulls')
        d.createObjectStore('thumbs')
        d.createObjectStore('meta')
      }
    },
    blocking(_current, _blocked, event) {
      // A newer version of the app is open elsewhere: step aside so it can upgrade.
      ;(event.target as IDBDatabase).close()
      opening = null
    },
    terminated() {
      opening = null
    },
  }).catch((e) => {
    opening = null
    throw e
  })
  return opening
}

export interface Data {
  totes: Tote[]
  items: Item[]
  photos: Photo[]
  /** When the last backup was made, or 0. */
  lastBackup: number
  /** Don't show the backup reminder before this time. */
  snoozeUntil: number
}

export async function loadAll(): Promise<Data> {
  const tx = (await db()).transaction(['totes', 'items', 'photos', 'meta'])
  const [totes, items, photos, lastBackup = 0, snoozeUntil = 0] = await Promise.all([
    tx.objectStore('totes').getAll(),
    tx.objectStore('items').getAll(),
    tx.objectStore('photos').getAll(),
    tx.objectStore('meta').get('lastBackup'),
    tx.objectStore('meta').get('snoozeUntil'),
  ])
  totes.sort((a, b) => a.number - b.number)
  photos.sort((a, b) => a.createdAt - b.createdAt)
  return { totes, items, photos, lastBackup, snoozeUntil }
}

export interface Change {
  putTotes?: Tote[]
  putItems?: Item[]
  putPhotos?: NewPhoto[]
  deleteTotes?: string[]
  deleteItems?: string[]
  deletePhotos?: string[]
}

/** Saves or removes several records together: either all of it happens or none of it. */
export async function write(change: Change) {
  const tx = (await db()).transaction(['totes', 'items', 'photos', 'fulls', 'thumbs'], 'readwrite')
  const totes = tx.objectStore('totes')
  const items = tx.objectStore('items')
  const photos = tx.objectStore('photos')
  const fulls = tx.objectStore('fulls')
  const thumbs = tx.objectStore('thumbs')
  await Promise.all([
    ...(change.deleteTotes ?? []).map((id) => totes.delete(id)),
    ...(change.deleteItems ?? []).map((id) => items.delete(id)),
    ...(change.deletePhotos ?? []).flatMap((id) => [photos.delete(id), fulls.delete(id), thumbs.delete(id)]),
    ...(change.putTotes ?? []).map((t) => totes.put(t)),
    ...(change.putItems ?? []).map((i) => items.put(i)),
    ...(change.putPhotos ?? []).flatMap((p) => [
      photos.put(p.photo), fulls.put(p.full, p.photo.id), thumbs.put(p.thumb, p.photo.id),
    ]),
    tx.done,
  ])
}

export async function getPicture(size: 'fulls' | 'thumbs', id: string) {
  return (await db()).get(size, id)
}

/** Reads whole photos, so that a deletion can be undone. */
export async function getPhotos(list: Photo[]): Promise<NewPhoto[]> {
  const d = await db()
  const found = await Promise.all(
    list.map(async (photo) => {
      const [full, thumb] = await Promise.all([d.get('fulls', photo.id), d.get('thumbs', photo.id)])
      return full && thumb ? { photo, full, thumb } : null
    }),
  )
  return found.filter((p): p is NewPhoto => p !== null)
}

export async function setMeta(key: 'lastBackup' | 'snoozeUntil', value: number) {
  await (await db()).put('meta', value, key)
}

/*
 * Restoring happens in two steps so that a failure can't harm existing data:
 * pictures are parked first (nothing refers to them yet), then one all-or-nothing
 * step swaps the old records for the new ones.
 */
export async function parkPicture(size: 'fulls' | 'thumbs', id: string, bytes: ArrayBuffer) {
  await (await db()).put(size, bytes, id)
}

export async function replaceAll(next: { totes: Tote[]; items: Item[]; photos: Photo[]; exportedAt: number }) {
  const tx = (await db()).transaction(['totes', 'items', 'photos', 'fulls', 'thumbs', 'meta'], 'readwrite')
  const keep = new Set(next.photos.map((p) => p.id))
  try {
    for (const size of ['fulls', 'thumbs'] as const) {
      const store = tx.objectStore(size)
      const keys = await store.getAllKeys()
      if (keys.filter((k) => keep.has(k)).length !== keep.size) throw new Error('Some photos were not saved')
      for (const k of keys) if (!keep.has(k)) store.delete(k)
    }
    tx.objectStore('totes').clear()
    tx.objectStore('items').clear()
    tx.objectStore('photos').clear()
    for (const t of next.totes) tx.objectStore('totes').add(t)
    for (const i of next.items) tx.objectStore('items').add(i)
    for (const p of next.photos) tx.objectStore('photos').add(p)
    tx.objectStore('meta').put(next.exportedAt, 'lastBackup')
    tx.objectStore('meta').delete('snoozeUntil')
  } catch (e) {
    tx.done.catch(() => {})
    tx.abort()
    throw e
  }
  await tx.done
}

/** Clears pictures parked by a restore that never finished. */
export async function removeParked() {
  const tx = (await db()).transaction(['photos', 'fulls', 'thumbs'], 'readwrite')
  const known = new Set(await tx.objectStore('photos').getAllKeys())
  for (const size of ['fulls', 'thumbs'] as const) {
    const store = tx.objectStore(size)
    for (const k of await store.getAllKeys()) if (!known.has(k)) store.delete(k)
  }
  await tx.done
}

/** Asks the phone not to clear our data when space runs low. */
export async function askForPersistentStorage() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist()
    }
  } catch {
    // Not supported here; the app still works.
  }
}
