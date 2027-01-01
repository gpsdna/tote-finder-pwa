import 'fake-indexeddb/auto'
import { expect, test } from 'vitest'
import { DB_NAME, loadAll, getPhotos } from '../src/db'

/*
 * Publishing stops if this fails. It opens data saved by the FIRST version of the app
 * with today's code. Never edit the old layout below to make it pass.
 */
test('totes saved by the first version survive every update', async () => {
  expect(DB_NAME).toBe('tote-finder')
  const tote = { id: 't1', number: 7, name: 'Tools', location: 'Garage', color: 'black', createdAt: 1, updatedAt: 1 }
  const item = { id: 'i1', toteId: 't1', name: 'tape', quantity: 3, notes: 'blue', takenOut: true, createdAt: 1, updatedAt: 1 }
  await new Promise<void>((done, fail) => {
    const open = indexedDB.open('tote-finder', 1)
    open.onupgradeneeded = () => {
      open.result.createObjectStore('totes', { keyPath: 'id' }).createIndex('number', 'number', { unique: true })
      open.result.createObjectStore('items', { keyPath: 'id' }).createIndex('toteId', 'toteId')
    }
    open.onerror = () => fail(open.error)
    open.onsuccess = () => {
      const tx = open.result.transaction(['totes', 'items'], 'readwrite')
      tx.objectStore('totes').put(tote)
      tx.objectStore('items').put(item)
      tx.oncomplete = () => { open.result.close(); done() }
    }
  })
  const now = await loadAll()
  expect(now.totes).toEqual([tote])
  expect(now.items).toEqual([item])
})

test('photos saved by the second version survive every update', async () => {
  const name = 'tote-finder'
  await new Promise<void>((done, fail) => {
    const open = indexedDB.open(name)
    open.onerror = () => fail(open.error)
    open.onsuccess = () => {
      const tx = open.result.transaction(['photos', 'fulls', 'thumbs'], 'readwrite')
      tx.objectStore('photos').put({ id: 'p1', ownerId: 'i1', width: 4, height: 3, createdAt: 2 })
      tx.objectStore('fulls').put(new Uint8Array([1, 2, 3]).buffer, 'p1')
      tx.objectStore('thumbs').put(new Uint8Array([4]).buffer, 'p1')
      tx.oncomplete = () => { open.result.close(); done() }
    }
  })
  const [photo] = await getPhotos((await loadAll()).photos)
  expect(photo.photo.ownerId).toBe('i1')
  expect([...new Uint8Array(photo.full)]).toEqual([1, 2, 3])
})
