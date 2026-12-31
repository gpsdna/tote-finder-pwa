import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Item, Tote } from './types'

/*
 * SAVED DATA LIVES HERE. Rules for future changes:
 *  - Never rename DB_NAME and never delete or recreate a store.
 *  - To add something, raise DB_VERSION and add a new "if (oldVersion < N)" step
 *    below, leaving every earlier step exactly as it is.
 */
export const DB_NAME = 'tote-finder'
export const DB_VERSION = 1

interface Schema extends DBSchema {
  totes: { key: string; value: Tote; indexes: { number: number } }
  items: { key: string; value: Item; indexes: { toteId: string } }
}

let opening: Promise<IDBPDatabase<Schema>> | null = null

function db() {
  opening ??= openDB<Schema>(DB_NAME, DB_VERSION, {
    upgrade(d, oldVersion) {
      if (oldVersion < 1) {
        d.createObjectStore('totes', { keyPath: 'id' }).createIndex('number', 'number', { unique: true })
        d.createObjectStore('items', { keyPath: 'id' }).createIndex('toteId', 'toteId')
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

export async function loadAll(): Promise<{ totes: Tote[]; items: Item[] }> {
  const tx = (await db()).transaction(['totes', 'items'])
  const [totes, items] = await Promise.all([
    tx.objectStore('totes').getAll(),
    tx.objectStore('items').getAll(),
  ])
  return { totes, items }
}

/** Saves or removes several records together: either all of it happens or none of it. */
export async function write(change: {
  putTotes?: Tote[]
  putItems?: Item[]
  deleteTotes?: string[]
  deleteItems?: string[]
}) {
  const tx = (await db()).transaction(['totes', 'items'], 'readwrite')
  const totes = tx.objectStore('totes')
  const items = tx.objectStore('items')
  await Promise.all([
    ...(change.deleteTotes ?? []).map((id) => totes.delete(id)),
    ...(change.deleteItems ?? []).map((id) => items.delete(id)),
    ...(change.putTotes ?? []).map((t) => totes.put(t)),
    ...(change.putItems ?? []).map((i) => items.put(i)),
    tx.done,
  ])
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
