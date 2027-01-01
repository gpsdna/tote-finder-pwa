import jsQR from 'jsqr'
import { expect, test } from 'vitest'
import { fitLines, labelCode, makePdf, qrSquares, readLabelCode, usualPaper } from '../src/labels'

const id = '3f2b8c1e-9a4d-4e7b-8c55-0d1e2f3a4b5c'

test('a printed code reads back as the same tote, even with a smudge', () => {
  const squares = qrSquares(labelCode(id))
  const k = 6, edge = 4, n = (squares.length + edge * 2) * k
  const px = new Uint8ClampedArray(n * n * 4).fill(255)
  squares.forEach((row, y) => row.forEach((dark, x) => {
    const dirt = Math.abs(x - 14) < 3 && Math.abs(y - 14) < 3
    for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) {
      const at = (((y + edge) * k + a) * n + (x + edge) * k + b) * 4
      px[at] = px[at + 1] = px[at + 2] = dark || dirt ? 0 : 255
    }
  }))
  expect(readLabelCode(jsQR(px, n, n)!.data)).toBe(id)
})
test('other codes are not mistaken for labels', () => {
  expect(readLabelCode('https://example.com')).toBeNull()
  expect(readLabelCode(` tote:${id} `)).toBe(id)
})
test('long names fit on two lines', () => {
  const fits = (s: string) => s.length <= 10
  expect(fitLines('Camping', fits)).toEqual(['Camping'])
  expect(fitLines('Old winter coats', fits)).toEqual(['Old winter', 'coats'])
  expect(fitLines('Supercalifragilistic things galore', fits)).toEqual(['Supercali…', 'things ga…'])
  expect(fitLines('Old winter coats and hats', fits, 3)).toEqual(['Old winter', 'coats and', 'hats'])
  expect(fitLines('', fits)).toEqual([])
})
test('paper follows the phone’s region', () => {
  expect([usualPaper('en-US'), usualPaper('en-GB'), usualPaper('de-DE')]).toEqual(['letter', 'a4', 'a4'])
})
test('the PDF index points at the right places', async () => {
  const jpeg = new Uint8Array([255, 216, 255, 217])
  const text = new TextDecoder('latin1').decode(await makePdf([{ jpeg, width: 1, height: 1 }, { jpeg, width: 1, height: 1 }], 'a4').arrayBuffer())
  const offsets = [...text.matchAll(/^(\d{10}) 00000 n/gm)].map((m) => Number(m[1]))
  expect(offsets).toHaveLength(8)
  offsets.forEach((o, n) => expect(text.slice(o).startsWith(`${n + 1} 0 obj`)).toBe(true))
})
