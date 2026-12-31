import { expect, test } from 'vitest'
import { backupDue, checkManifest, makeBackup, makeCsv, readBackup } from '../src/backup'

const tote = { id: 't1', number: 3, name: 'Tools, etc', location: 'Garage, floor', color: 'red', createdAt: 1, updatedAt: 1 }
const item = { id: 'i1', toteId: 't1', name: '5" nails', quantity: 2, notes: 'line one\nline two', takenOut: true, createdAt: 1, updatedAt: 1 }
const photo = { id: 'p1', ownerId: 'i1', createdAt: 1 }
const read = async () => new Uint8Array(3_000_000).fill(7).buffer
const data = { totes: [tote], items: [item], photos: [photo] }

test('a backup reads back the same', async () => {
  const { file } = await makeBackup(data, undefined, read)
  expect(file.name).toMatch(/^tote-finder-backup-\d{4}-\d\d-\d\d\.zip$/)
  const m = await readBackup(file)
  expect(m.totes).toEqual([tote])
  expect(m.items).toEqual([item])
  expect(m.photos).toEqual([{ ...photo, size: 3_000_000, thumbSize: 3_000_000 }])
})

test('wrong, cut-off and newer files are refused', async () => {
  const { file } = await makeBackup(data, undefined, read)
  await expect(readBackup(new Blob(['hello']))).rejects.toThrow('isn’t a Tote Finder backup')
  await expect(readBackup(file.slice(0, 4_000_000))).rejects.toThrow('damaged')
  const m = { app: 'tote-finder', format: 1, exportedAt: 1, ...data }
  expect(() => checkManifest({ ...m, format: 99 })).toThrow('newer version')
  expect(() => checkManifest({ ...m, totes: [tote, { ...tote, id: 't2' }] })).toThrow('damaged')
  expect(() => checkManifest({ ...m, items: [{ ...item, toteId: 'gone' }] })).toThrow('damaged')
})

test('CSV copes with commas, quotes and new lines', () => {
  expect(makeCsv([tote], [item])).toBe(
    '\ufeffItem,Quantity,Taken out,Notes,Tote number,Tote name,Location\r\n' +
    '"5"" nails",2,Yes,"line one\nline two",3,"Tools, etc","Garage, floor"\r\n')
})

test('reminder is monthly, and a week for the first backup', () => {
  const DAY = 86_400_000
  const d = { ...data, lastBackup: 0, snoozeUntil: 0 }
  expect(backupDue(d, 6 * DAY)).toBe(false)
  expect(backupDue(d, 8 * DAY)).toBe(true)
  expect(backupDue({ ...d, snoozeUntil: 9 * DAY }, 8 * DAY)).toBe(false)
  expect(backupDue({ ...d, lastBackup: 10 * DAY }, 39 * DAY)).toBe(false)
  expect(backupDue({ ...d, lastBackup: 10 * DAY }, 41 * DAY)).toBe(true)
  expect(backupDue({ ...d, totes: [] }, 99 * DAY)).toBe(false)
})
