import { expect, test } from 'vitest'
import { parseItems } from '../src/parse'

test.each([
  ['tape x3, scissors', [['tape', 3], ['scissors', 1]]],
  ['tape X 3\nrope ×2\r\n', [['tape', 3], ['rope', 2]]],
  ['3x tape, 2 x glue sticks', [['tape', 3], ['glue sticks', 2]]],
  ['2x4 lumber, wood 2 x 4', [['2x4 lumber', 1], ['wood 2 x 4', 1]]],
  ['- hats\n• gloves x2', [['hats', 1], ['gloves', 2]]],
  ['box, , ,\n\n', [['box', 1]]],
  ['nails x0', [['nails', 1]]],
  ['AA batteries, Xbox 360, T-shirt', [['AA batteries', 1], ['Xbox 360', 1], ['T-shirt', 1]]],
])('%j', (text, want) => {
  expect(parseItems(text).map((p) => [p.name, p.quantity])).toEqual(want)
})
