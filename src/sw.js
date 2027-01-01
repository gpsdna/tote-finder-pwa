/*
 * Keeps a full copy of the app on the phone so it opens with no signal.
 * It only ever touches its own copies of the app's files. Totes and photos live in
 * IndexedDB, which this file never uses, so an update can't affect them.
 */
const VERSION = '__VERSION__'
const FILES = __FILES__
const PAGE_HASH = '__PAGE_HASH__'
const PREFIX = 'tote-finder-app-'
const CACHE = PREFIX + VERSION

self.addEventListener('install', (e) => {
  // All or nothing: if anything is missing, the version already on the phone stays in use.
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    try {
      await cache.addAll(FILES.map((f) => new Request(f, { cache: f.startsWith('assets/') ? 'default' : 'reload' })))
      // The page must belong to this exact version, not one still stored along the way.
      const page = await (await cache.match('index.html')).arrayBuffer()
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', page))].map((b) => b.toString(16).padStart(2, '0')).join('')
      if (hash !== PAGE_HASH) throw new Error('The page and this version do not match yet')
    } catch (error) {
      await caches.delete(CACHE)
      throw error
    }
  })())
})

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

// Sent when the person taps Update.
self.addEventListener('message', (e) => {
  if (e.data === 'update') self.skipWaiting()
})

const SAVED = new Set(FILES.map((f) => new URL(f, self.registration.scope).href))

self.addEventListener('fetch', (e) => {
  const { request } = e
  const url = request.url.split(/[?#]/)[0]
  const page = request.mode === 'navigate'
  // Everything else, such as the photo helper's download, goes straight through.
  if (request.method !== 'GET' || !(page || SAVED.has(url))) return
  e.respondWith((async () => {
    const cache = await caches.open(CACHE)
    return (await cache.match(page ? 'index.html' : url)) ?? fetch(request)
  })())
})
