import qrcode from 'qrcode-generator'
import type { Tote } from './types'

/*
 * A label's code holds only the tote's permanent id, never its contents. Renaming,
 * renumbering or restoring a tote keeps the same id, so printed labels keep working.
 * Labels are already stuck on real totes: this format must never change.
 */
const PREFIX = 'TOTE:'
export const labelCode = (toteId: string) => PREFIX + toteId.toUpperCase()

/** The tote id inside a scanned code, or null if it isn't one of our labels. */
export function readLabelCode(text: string): string | null {
  const code = text.trim()
  return code.toUpperCase().startsWith(PREFIX) ? code.slice(PREFIX.length).toLowerCase() : null
}

/** The QR pattern as rows of dark (true) and light squares. */
export function qrSquares(text: string): boolean[][] {
  // Q: still readable with about a quarter of it scuffed or dirty.
  const qr = qrcode(0, 'Q')
  qr.addData(text, 'Alphanumeric')
  qr.make()
  const n = qr.getModuleCount()
  return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => qr.isDark(y, x)))
}

export type Paper = 'letter' | 'a4'
export type LabelSize = 'large' | 'small'
const PAPERS = { letter: { w: 215.9, h: 279.4 }, a4: { w: 210, h: 297 } }
const GRIDS = { large: { cols: 2, rows: 3, h: 84 }, small: { cols: 3, rows: 5, h: 50 } }
const MARGIN = 11
export const perPage = (size: LabelSize) => GRIDS[size].cols * GRIDS[size].rows
export const PAPER_ASPECT = (p: Paper) => PAPERS[p].w / PAPERS[p].h

/** The US, Canada and a few others use Letter; everyone else uses A4. */
export const usualPaper = (locale = navigator.language): Paper =>
  /-(US|CA|MX|PH|CL|CO|VE)\b/i.test(locale) || /^en$/i.test(locale) ? 'letter' : 'a4'

const FONT = "'Outfit Variable', -apple-system, sans-serif"

/** Splits a name over a few lines, shortening it if it still doesn't fit. */
export function fitLines(text: string, fits: (s: string) => boolean, most = 2): string[] {
  const shorten = (s: string) => {
    if (fits(s)) return s
    const letters = [...s]
    while (letters.length > 1 && !fits(letters.join('').trimEnd() + '…')) letters.pop()
    return letters.join('').trimEnd() + '…'
  }
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  while (words.length) {
    if (lines.length === most - 1) return [...lines, shorten(words.join(' '))]
    let line = words.shift()!
    while (words.length && fits(`${line} ${words[0]}`)) line += ` ${words.shift()}`
    lines.push(shorten(line))
  }
  return lines
}

function drawLabel(c: CanvasRenderingContext2D, tote: Tote, x: number, y: number, w: number, h: number, size: LabelSize) {
  const pad = size === 'large' ? 6 : 4
  const big = size === 'large'
  const nameSize = big ? 6.4 : 4.2
  const nameRoom = nameSize * 1.2 * 2 + 3
  const qrSide = Math.min(h - pad * 2 - nameRoom, w * (big ? 0.58 : 0.55))

  c.strokeStyle = '#b5b5b5'
  c.lineWidth = 0.25
  c.setLineDash([1.6, 1.6])
  c.strokeRect(x, y, w, h)
  c.setLineDash([])

  const squares = qrSquares(labelCode(tote.id))
  const step = qrSide / squares.length
  c.fillStyle = '#000'
  squares.forEach((row, j) => row.forEach((dark, i) => {
    // A hair of overlap avoids white seams between squares.
    if (dark) c.fillRect(x + pad + i * step, y + pad + j * step, step + 0.03, step + 0.03)
  }))

  c.textAlign = 'center'
  c.textBaseline = 'alphabetic'
  const numberRoom = w - qrSide - pad * 2.5
  const middle = x + pad + qrSide + pad * 0.25 + (w - pad * 1.25 - qrSide) / 2
  const number = String(tote.number)
  let fontSize = big ? 30 : 17
  c.font = `600 ${fontSize}px ${FONT}`
  fontSize = Math.min(fontSize, (fontSize * numberRoom) / c.measureText(number).width)
  c.font = `600 ${fontSize}px ${FONT}`
  c.fillText(number, middle, y + pad + qrSide / 2 + fontSize * 0.35)

  c.textAlign = 'left'
  c.font = `500 ${nameSize}px ${FONT}`
  const lines = fitLines(tote.name, (s) => c.measureText(s).width <= w - pad * 2)
  lines.forEach((line, n) => c.fillText(line, x + pad, y + pad + qrSide + 3 + nameSize * (1.1 + n * 1.2)))
}

/** Draws one sheet. `dots` is the number of dots per millimetre. */
export function drawSheet(totes: Tote[], paper: Paper, size: LabelSize, dots: number): HTMLCanvasElement {
  const { w, h } = PAPERS[paper]
  const grid = GRIDS[size]
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * dots)
  canvas.height = Math.round(h * dots)
  const c = canvas.getContext('2d')!
  c.scale(dots, dots)
  c.fillStyle = '#fff'
  c.fillRect(0, 0, w, h)
  const labelW = (w - MARGIN * 2) / grid.cols
  totes.forEach((t, n) => {
    drawLabel(c, t, MARGIN + (n % grid.cols) * labelW, MARGIN + Math.floor(n / grid.cols) * grid.h, labelW, grid.h, size)
  })
  return canvas
}

/** Wraps page pictures in a PDF, which any iPhone can print or save. */
export function makePdf(pages: { jpeg: Uint8Array; width: number; height: number }[], paper: Paper): Blob {
  const points = (mm: number) => ((mm / 25.4) * 72).toFixed(2)
  const size = `${points(PAPERS[paper].w)} ${points(PAPERS[paper].h)}`
  const [wide, high] = size.split(' ')
  const ascii = new TextEncoder()
  const parts: Uint8Array<ArrayBuffer>[] = []
  const starts: number[] = []
  let at = 0
  const put = (data: string | Uint8Array) => {
    const bytes = new Uint8Array(typeof data === 'string' ? ascii.encode(data) : data)
    parts.push(bytes)
    at += bytes.length
  }
  const object = (n: number, body: string, data?: Uint8Array) => {
    starts[n] = at
    put(`${n} 0 obj\n${body}\n`)
    if (data) {
      put('stream\n')
      put(data)
      put('\nendstream\n')
    }
    put('endobj\n')
  }
  put('%PDF-1.4\n')
  object(1, '<< /Type /Catalog /Pages 2 0 R >>')
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`)
  pages.forEach((p, i) => {
    const n = 3 + i * 3
    const draw = ascii.encode(`q ${wide} 0 0 ${high} 0 0 cm /P Do Q`)
    object(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${size}] /Contents ${n + 1} 0 R /Resources << /XObject << /P ${n + 2} 0 R >> >> >>`)
    object(n + 1, `<< /Length ${draw.length} >>`, draw)
    object(n + 2, `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>`, p.jpeg)
  })
  const table = at
  const count = 3 + pages.length * 3
  put(`xref\n0 ${count}\n0000000000 65535 f \n`)
  for (let n = 1; n < count; n++) put(`${String(starts[n]).padStart(10, '0')} 00000 n \n`)
  put(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`)
  return new Blob(parts, { type: 'application/pdf' })
}

/** The finished file: as many pages as the totes need, at print quality. */
export async function labelsPdf(totes: Tote[], paper: Paper, size: LabelSize): Promise<File> {
  await document.fonts?.load(`600 30px ${FONT}`).catch(() => {})
  const pages = []
  for (let i = 0; i < totes.length; i += perPage(size)) {
    const canvas = drawSheet(totes.slice(i, i + perPage(size)), paper, size, 8)
    const { width, height } = canvas
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9))
    canvas.width = canvas.height = 0
    if (!blob) throw new Error('The labels could not be drawn')
    pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width, height })
  }
  return new File([makePdf(pages, paper)], 'tote-labels.pdf', { type: 'application/pdf' })
}

/*
 * Single labels for a NIIMBOT B1. Its print head has 8 dots per millimetre and covers the
 * middle 48 mm, so nothing is drawn near the edges and every QR square is a whole number of dots.
 */
export type RollSize = '50x30' | '40x30' | '50x50'
const DOTS = 8
/** Pictures are this many times larger than the print head needs, so resizing stays sharp. */
const ENLARGE = 3

export function drawRollLabel(tote: Tote, size: RollSize): HTMLCanvasElement {
  const [w, h] = size.split('x').map((mm) => Number(mm) * DOTS)
  const canvas = document.createElement('canvas')
  canvas.width = w * ENLARGE
  canvas.height = h * ENLARGE
  const c = canvas.getContext('2d')!
  c.scale(ENLARGE, ENLARGE)
  c.fillStyle = '#fff'
  c.fillRect(0, 0, w, h)
  c.fillStyle = '#000'
  const pad = 16
  const wide = w > h
  const squares = qrSquares(labelCode(tote.id))
  const dot = Math.floor((wide ? Math.min(h - pad * 2, w * 0.55) : h - pad * 3 - 92) / squares.length)
  const side = dot * squares.length
  const left = wide ? pad + 2 : Math.round((w - side) / 2)
  const top = wide ? Math.round((h - side) / 2) : pad + 4
  squares.forEach((row, y) => row.forEach((dark, x) => dark && c.fillRect(left + x * dot, top + y * dot, dot, dot)))

  const number = String(tote.number)
  const numberSize = (most: number, room: number) => {
    c.font = `600 ${most}px ${FONT}`
    const fitted = Math.min(most, (most * room) / c.measureText(number).width)
    c.font = `600 ${fitted}px ${FONT}`
    return fitted
  }
  let nameSize = 25
  const nameLines = (room: number, most: number) => {
    c.font = `600 ${nameSize}px ${FONT}`
    // A slightly smaller name beats one with its longest word cut short.
    const longest = Math.max(0, ...tote.name.split(/\s+/).map((word) => c.measureText(word).width))
    if (longest > room) nameSize = Math.max(17, Math.floor((nameSize * room) / longest))
    c.font = `600 ${nameSize}px ${FONT}`
    return fitLines(tote.name, (s) => c.measureText(s).width <= room, most)
  }
  if (wide) {
    // The number above the name, beside the code.
    const x = left + side + dot * 2
    const room = w - pad - x
    const lines = nameLines(room, 3)
    const tall = numberSize(104, room)
    const block = tall * 0.72 + (lines.length ? 14 + lines.length * nameSize * 1.15 : 0)
    let y = (h - block) / 2 + tall * 0.72
    c.fillText(number, x, y)
    c.font = `600 ${nameSize}px ${FONT}`
    y += 14
    for (const line of lines) c.fillText(line, x, (y += nameSize * 1.15) - nameSize * 0.15)
  } else {
    // The number and name side by side, under the code.
    const middle = (top + side + h) / 2
    const tall = numberSize(88, w * 0.4)
    const numberWidth = c.measureText(number).width
    const room = w - pad * 2 - numberWidth - 18
    const lines = nameLines(room, 2)
    const nameWidth = Math.max(0, ...lines.map((l) => c.measureText(l).width))
    const x = (w - numberWidth - (lines.length ? 18 + nameWidth : 0)) / 2
    numberSize(88, w * 0.4)
    c.fillText(number, x, middle + tall * 0.36)
    c.font = `600 ${nameSize}px ${FONT}`
    lines.forEach((line, n) => c.fillText(line, x + numberWidth + 18, middle + nameSize * (0.36 + (n - (lines.length - 1) / 2) * 1.15)))
  }

  // Thermal printers only print black or nothing, so decide each dot here instead of leaving greys.
  const picture = c.getImageData(0, 0, canvas.width, canvas.height)
  for (let i = 0; i < picture.data.length; i += 4) {
    picture.data[i] = picture.data[i + 1] = picture.data[i + 2] = picture.data[i] < 140 ? 0 : 255
  }
  c.putImageData(picture, 0, 0)
  return canvas
}

/** One picture per tote, ready for the NIIMBOT app. */
export async function rollLabels(totes: Tote[], size: RollSize): Promise<File[]> {
  await document.fonts?.load(`600 30px ${FONT}`).catch(() => {})
  const files: File[] = []
  for (const tote of totes) {
    const canvas = drawRollLabel(tote, size)
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
    canvas.width = canvas.height = 0
    if (!blob) throw new Error('The labels could not be drawn')
    files.push(new File([blob], `tote-${tote.number}-label.png`, { type: 'image/png' }))
  }
  return files
}
