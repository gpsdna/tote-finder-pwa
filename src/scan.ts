import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

// The library would otherwise fetch this part from another website; ours ships with the app.
prepareZXingModule({ overrides: { locateFile: () => wasmUrl } })

/** Loads the reader; fails if it can't be reached. */
export const readerReady = () => prepareZXingModule({ overrides: { locateFile: () => wasmUrl }, fireImmediately: true })

const canvas = document.createElement('canvas')

/** Reads a QR code from a picture or video frame. With several in view, the one nearest the middle wins. */
export async function findCode(source: CanvasImageSource, w: number, h: number, longest: number, careful = false): Promise<string | null> {
  const k = Math.min(1, longest / Math.max(w, h))
  canvas.width = Math.round(w * k)
  canvas.height = Math.round(h * k)
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  c.drawImage(source, 0, 0, canvas.width, canvas.height)
  const picture = c.getImageData(0, 0, canvas.width, canvas.height)
  const found = await readBarcodes(picture, { formats: ['QRCode'], tryHarder: true, tryInvert: careful, maxNumberOfSymbols: 20 })
  const away = ({ position: p }: (typeof found)[number]) =>
    Math.hypot((p.topLeft.x + p.bottomRight.x - picture.width) / 2, (p.topLeft.y + p.bottomRight.y - picture.height) / 2)
  return found.filter((f) => f.text).sort((a, b) => away(a) - away(b))[0]?.text ?? null
}
