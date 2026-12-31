import { expect, test } from 'vitest'
import { answer, search } from '../src/search'
import type { Item, Tote } from '../src/types'

const tote = (number: number, name: string, location: string): Tote =>
  ({ id: `t${number}`, number, name, location, color: 'red', createdAt: 0, updatedAt: 0 })
const item = (n: number, name: string, more: Partial<Item> = {}): Item =>
  ({ id: name, toteId: `t${n}`, name, quantity: 1, notes: '', takenOut: false, createdAt: 0, updatedAt: 0, ...more })

const totes = [tote(3, 'Camping', 'Garage, top shelf'), tote(5, 'Christmas', 'Attic'), tote(8, '', '')]
const items = [
  item(3, 'Flashlight'), item(3, 'Extension cords'), item(3, 'Tent'), item(3, 'Screwdriver set'),
  item(5, 'String lights'), item(5, 'AA batteries'), item(5, 'Gift boxes'), item(5, 'Playing cards'),
  item(5, 'Duct tape'), item(8, 'Packing tape'), item(8, 'Pocket knife'), item(8, 'Café mugs'),
  item(8, 'Air pump', { takenOut: true, notes: 'for the paddle board' }),
]
const ask = (q: string) => answer(search(q, totes, items)).text
const first = (q: string) => {
  const r = search(q, totes, items)
  return (r.yes[0] ?? r.maybe[0])?.item.name
}

const T3 = 'Yes, in tote 3 (Garage, top shelf)'
test.each([
  ['tent', T3], ['TENTS', T3], ['Do I have any tents?', T3], ['extension cord', T3], ['cord extension', T3],
  ['flash light', T3], ['screw driver', T3], ['flashl', T3],
  ['battery', 'Yes, in tote 5 (Attic)'], ['batteries', 'Yes, in tote 5 (Attic)'], ['batterys', 'Yes, in tote 5 (Attic)'], ['box', 'Yes, in tote 5 (Attic)'],
  ['knives', 'Yes, in tote 8'], ['cafe mug', 'Yes, in tote 8'],
  ['tape', 'Yes, in totes 5 and 8'],
  ['air pump', 'Yes, but it’s taken out of tote 8'],
  ['ladder', 'Not in any tote you’ve listed'], ['tent ladder', 'Not in any tote you’ve listed'],
])('%s', (q, want) => expect(ask(q)).toBe(want))

test.each([
  ['flashlihgt', 'Flashlight'], ['screwdirver', 'Screwdriver set'], ['extention cord', 'Extension cords'],
  ['batery', 'AA batteries'], ['tnet', 'Tent'],
  ['car', 'Playing cards'], ['paddle board', 'Air pump'],
])('typo or fragment "%s" is only a maybe', (q, want) => {
  expect(search(q, totes, items).yes).toEqual([])
  expect(first(q)).toBe(want)
})

test('totes can be found by number and name', () => {
  expect(search('tote 5', totes, items).totes.map((t) => t.number)).toEqual([5])
  expect(search('camping', totes, items).totes.map((t) => t.number)).toEqual([3])
})
test('blank and punctuation searches are harmless', () => {
  expect(search('  ?!', totes, items)).toEqual({ yes: [], maybe: [], totes: [] })
})
