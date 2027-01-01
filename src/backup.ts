import { Unzip, UnzipPassThrough, Zip, ZipPassThrough } from 'fflate'
import { getPicture, parkPicture, replaceAll, type Data } from './db'
import { BIN_COLORS, type Item, type Photo, type Tote } from './types'

/*
 * A backup is an ordinary .zip file:
 *   backup.json        every tote, item and photo record
 *   photos/<id>.jpg    the photos
 *   thumbs/<id>.jpg    small versions for lists
 * Old backups must always stay restorable, so only ever add to this format.
 */
const FORMAT = 1

interface Manifest {
  app: 'tote-finder'
  format: number
  exportedAt: number
  totes: Tote[]
  items: Item[]
  /** size: bytes in the full photo, used to spot a damaged file. */
  photos: (Photo & { size: number; thumbSize: number })[]
}

export const fileDate = (t = Date.now()) => {
  const d = new Date(t)
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}

type Source = Pick<Data, 'totes' | 'items' | 'photos'>
type Read = typeof getPicture

export async function makeBackup(data: Source, onProgress: (share: number) => void = () => {}, read: Read = getPicture) {
  const exportedAt = Date.now()
  // Finished pieces go into Blobs, which the phone can keep outside of memory.
  const blobs: Blob[] = []
  let pending: Uint8Array<ArrayBuffer>[] = []
  let failure: Error | null = null
  const flush = () => {
    if (pending.length) blobs.push(new Blob(pending))
    pending = []
  }
  const zip = new Zip((err, chunk) => {
    if (err) failure = err
    else pending.push(chunk as Uint8Array<ArrayBuffer>)
  })
  const add = (name: string, bytes: Uint8Array) => {
    const entry = new ZipPassThrough(name)
    zip.add(entry)
    entry.push(bytes, true)
    if (failure) throw failure
  }

  const photos: Manifest['photos'] = []
  for (const [n, p] of data.photos.entries()) {
    const [full, thumb] = await Promise.all([read('fulls', p.id), read('thumbs', p.id)])
    if (!full || !thumb) throw new Error('A photo could not be read')
    add(`photos/${p.id}.jpg`, new Uint8Array(full))
    add(`thumbs/${p.id}.jpg`, new Uint8Array(thumb))
    photos.push({ ...p, size: full.byteLength, thumbSize: thumb.byteLength })
    flush()
    onProgress((n + 1) / data.photos.length)
  }
  const manifest: Manifest = { app: 'tote-finder', format: FORMAT, exportedAt, totes: data.totes, items: data.items, photos }
  add('backup.json', new TextEncoder().encode(JSON.stringify(manifest)))
  zip.end()
  flush()
  return { exportedAt, file: new File(blobs, `tote-finder-backup-${fileDate(exportedAt)}.zip`, { type: 'application/zip' }) }
}

export class BackupError extends Error {}
const NOT_OURS = 'That isn’t a Tote Finder backup. Look for a file named “tote-finder-backup” followed by a date.'
const DAMAGED = 'This backup file is damaged or incomplete, so nothing was changed. Try another backup.'

async function eachEntry(file: Blob, wanted: (name: string) => boolean, use: (name: string, bytes: Uint8Array<ArrayBuffer>) => Promise<void> | void) {
  const done: { name: string; bytes: Uint8Array<ArrayBuffer> }[] = []
  const unzip = new Unzip((entry) => {
    if (!wanted(entry.name)) return
    const parts: Uint8Array[] = []
    entry.ondata = (err, chunk, final) => {
      if (err) throw err
      parts.push(chunk)
      if (!final) return
      const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
      let at = 0
      for (const p of parts) {
        bytes.set(p, at)
        at += p.length
      }
      done.push({ name: entry.name, bytes })
    }
    entry.start()
  })
  unzip.register(UnzipPassThrough)
  const STEP = 1 << 20
  for (let at = 0; at < file.size; at += STEP) {
    unzip.push(new Uint8Array(await file.slice(at, at + STEP).arrayBuffer()), at + STEP >= file.size)
    for (const d of done.splice(0)) await use(d.name, d.bytes)
  }
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')
const time = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Date.now())
const isId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,64}$/.test(v)
const records = (v: unknown) => {
  if (!Array.isArray(v)) throw new BackupError(DAMAGED)
  return v as Record<string, unknown>[]
}

/** Checks every record, so a bad file can never put broken data in the app. */
export function checkManifest(raw: unknown): Manifest {
  const m = raw as Partial<Manifest> | null
  if (!m || m.app !== 'tote-finder') throw new BackupError(NOT_OURS)
  if (typeof m.format !== 'number' || m.format > FORMAT) {
    throw new BackupError('This backup was made by a newer version of Tote Finder. Close the app, open it again, then retry.')
  }
  const numbers = new Set<number>()
  const ids = new Set<string>()
  const unique = (id: unknown): id is string => isId(id) && !ids.has(id) && !!ids.add(id)

  const totes = records(m.totes).map((t): Tote => {
    const number = Number(t.number)
    if (!unique(t.id) || !Number.isInteger(number) || number < 1 || numbers.has(number)) throw new BackupError(DAMAGED)
    numbers.add(number)
    return {
      id: t.id, number, name: text(t.name, 80), location: text(t.location, 80),
      color: BIN_COLORS.some((c) => c.id === t.color) ? (t.color as string) : BIN_COLORS[0].id,
      ...(isId(t.cover) && { cover: t.cover }),
      createdAt: time(t.createdAt), updatedAt: time(t.updatedAt),
    }
  })
  const toteIds = new Set(totes.map((t) => t.id))
  const items = records(m.items).map((i): Item => {
    if (!unique(i.id) || !toteIds.has(i.toteId as string)) throw new BackupError(DAMAGED)
    return {
      id: i.id, toteId: i.toteId as string, name: text(i.name, 1000) || 'Unnamed item',
      quantity: Math.min(9999, Math.max(1, Math.round(Number(i.quantity)) || 1)),
      notes: text(i.notes, 5000), takenOut: i.takenOut === true,
      createdAt: time(i.createdAt), updatedAt: time(i.updatedAt),
    }
  })
  const owners = new Set(ids)
  const photos = records(m.photos).map((p) => {
    if (!unique(p.id) || !owners.has(p.ownerId as string)) throw new BackupError(DAMAGED)
    return {
      id: p.id, ownerId: p.ownerId as string, createdAt: time(p.createdAt),
      size: Number(p.size), thumbSize: Number(p.thumbSize),
    }
  })
  return { app: 'tote-finder', format: m.format, exportedAt: time(m.exportedAt), totes, items, photos }
}

/** Reads what's in a backup without changing anything. */
export async function readBackup(file: Blob): Promise<Manifest> {
  let json: unknown
  try {
    const start = new Uint8Array(await file.slice(0, 4).arrayBuffer())
    if (start[0] !== 0x50 || start[1] !== 0x4b) throw new BackupError(NOT_OURS)
    await eachEntry(file, (n) => n === 'backup.json', (_n, bytes) => {
      json = JSON.parse(new TextDecoder().decode(bytes))
    })
  } catch (e) {
    throw e instanceof BackupError ? e : new BackupError(DAMAGED)
  }
  if (json === undefined) throw new BackupError(DAMAGED)
  return checkManifest(json)
}

export async function restoreBackup(file: Blob, m: Manifest, onProgress: (share: number) => void) {
  // Fresh ids, so parked pictures can't overwrite ones already in use.
  const fresh = new Map(m.photos.map((p) => [p.id, crypto.randomUUID()]))
  const expected = new Map<string, { size: 'fulls' | 'thumbs'; id: string; bytes: number }>()
  for (const p of m.photos) {
    expected.set(`photos/${p.id}.jpg`, { size: 'fulls', id: fresh.get(p.id)!, bytes: p.size })
    expected.set(`thumbs/${p.id}.jpg`, { size: 'thumbs', id: fresh.get(p.id)!, bytes: p.thumbSize })
  }
  const total = expected.size
  try {
    await eachEntry(file, (n) => expected.has(n), async (name, bytes) => {
      const e = expected.get(name)
      if (!e || e.bytes !== bytes.length) throw new BackupError(DAMAGED)
      await parkPicture(e.size, e.id, bytes.buffer)
      expected.delete(name)
      onProgress(1 - expected.size / total)
    })
  } catch (e) {
    if (e instanceof DOMException) throw e
    throw new BackupError(DAMAGED)
  }
  if (expected.size) throw new BackupError(DAMAGED)
  await replaceAll({
    totes: m.totes.map(({ cover, ...t }) => (cover && fresh.has(cover) ? { ...t, cover: fresh.get(cover)! } : t)),
    items: m.items, exportedAt: m.exportedAt,
    photos: m.photos.map((p) => ({ id: fresh.get(p.id)!, ownerId: p.ownerId, createdAt: p.createdAt })),
  })
}

export function makeCsv(totes: Tote[], items: Item[]): string {
  const cell = (v: string | number) => {
    const s = String(v)
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const rows: (string | number)[][] = [['Item', 'Quantity', 'Taken out', 'Notes', 'Tote number', 'Tote name', 'Location']]
  for (const t of totes) {
    for (const i of items.filter((x) => x.toteId === t.id).sort((a, b) => a.name.localeCompare(b.name))) {
      rows.push([i.name, i.quantity, i.takenOut ? 'Yes' : 'No', i.notes, t.number, t.name, t.location])
    }
  }
  // The leading mark tells Excel and Numbers that accents and symbols are UTF-8.
  return '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

/** Opens the iPhone share sheet, or downloads where there isn't one. False means cancelled. */
export async function handOver(what: File | File[]): Promise<boolean> {
  const files = Array.isArray(what) ? what : [what]
  if (navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files })
      return true
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return false
      // Sharing isn't possible after all: fall through to a download.
    }
  }
  for (const file of files) {
    const url = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = url
    a.download = file.name
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
  return true
}

const DAY = 86_400_000

/** Monthly, except that the very first backup is suggested after a week. */
export function backupDue(d: Data, now = Date.now()): boolean {
  if (!d.totes.length || now < d.snoozeUntil) return false
  if (d.lastBackup) return now - d.lastBackup >= 30 * DAY
  return now - Math.min(...d.totes.map((t) => t.createdAt)) >= 7 * DAY
}
export const SNOOZE_MS = 3 * DAY
