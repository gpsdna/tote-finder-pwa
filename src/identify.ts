// Change the folder name (v1, v2...) whenever the model files change.
const MODEL_FOLDER = 'model/v2/'
export const MODEL_CACHE = 'tote-finder-model-v2'
/** The picture size the model expects. */
export const VIEW = 256
/** Rough download size, for the progress display. */
export const DOWNLOAD_BYTES = 83_900_000

export interface Guess {
  name: string
  /** 0 to 1. Above SURE, the first guess is nearly always right. */
  chance: number
}
export const SURE = 0.7

export interface ToWorker {
  id: number
  /** The same photo prepared in different ways; the results are combined. */
  views: Uint8ClampedArray[]
  base: string
}
export type FromWorker =
  | { type: 'progress'; bytes: number }
  | { type: 'guesses'; id: number; guesses: Guess[] }
  | { type: 'failed'; id: number; reason: string }

/** True once the helper has been downloaded to this phone. */
export async function helperSaved(): Promise<boolean> {
  try {
    const cache = await caches.open(MODEL_CACHE)
    return !!(await cache.match(new URL(MODEL_FOLDER + 'vision.onnx', document.baseURI).href))
  } catch {
    return false
  }
}

/** Clears out the files of earlier versions of the helper. */
export async function removeOldHelpers() {
  try {
    for (const name of await caches.keys()) {
      if (name.startsWith('tote-finder-model-') && name !== MODEL_CACHE) await caches.delete(name)
    }
  } catch {
    // Nothing to clear.
  }
}

let worker: Worker | null = null
let nextId = 1
let idle = 0

/** Frees the memory the helper uses. */
export function stopHelper() {
  worker?.terminate()
  worker = null
}

/** Where the person tapped, from 0 to 1 across and down the photo. */
export interface Spot {
  x: number
  y: number
}

/**
 * Two looks at the photo, which together are more reliable than one. Normally that's all
 * of it and its middle; after a tap, a close and a wider look around that spot.
 */
async function toViews(picture: ArrayBuffer, spot?: Spot): Promise<Uint8ClampedArray[]> {
  const url = URL.createObjectURL(new Blob([picture], { type: 'image/jpeg' }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const { naturalWidth: w, naturalHeight: h } = img
    const [long, short] = [Math.max(w, h), Math.min(w, h)]
    const canvas = document.createElement('canvas')
    const big = document.createElement('canvas')
    canvas.width = canvas.height = VIEW
    big.width = big.height = VIEW * 2
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const bigCtx = big.getContext('2d')!
    ctx.imageSmoothingQuality = bigCtx.imageSmoothingQuality = 'high'

    // The usual color along the photo's edges, for filling any space around it.
    ctx.drawImage(img, 0, 0, 32, 32)
    const small = ctx.getImageData(0, 0, 32, 32).data
    const edge = [...Array(1024).keys()].filter((i) => i < 32 || i >= 992 || i % 32 === 0 || i % 32 === 31)
    const middle = (c: number) => edge.map((i) => small[i * 4 + c]).sort((a, b) => a - b)[edge.length >> 1]
    const fill = `rgb(${middle(0)} ${middle(1)} ${middle(2)})`

    /** A square of the photo. Shrinking in two steps keeps fine detail clean. */
    const square = (left: number, top: number, side: number) => {
      const k = big.width / side
      bigCtx.fillStyle = fill
      bigCtx.fillRect(0, 0, big.width, big.height)
      bigCtx.drawImage(img, -left * k, -top * k, w * k, h * k)
      ctx.drawImage(big, 0, 0, VIEW, VIEW)
      return ctx.getImageData(0, 0, VIEW, VIEW).data
    }
    if (!spot) return [square((w - long) / 2, (h - long) / 2, long), square((w - short) / 2, (h - short) / 2, short)]
    return [0.35, 0.55].map((share) => {
      const side = Math.min(short, share * long)
      const inside = (at: number, size: number) => Math.min(Math.max(at * size - side / 2, 0), size - side)
      return square(inside(spot.x, w), inside(spot.y, h), side)
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function identify(picture: ArrayBuffer, onProgress: (share: number) => void, spot?: Spot): Promise<Guess[]> {
  const views = await toViews(picture, spot)
  clearTimeout(idle)
  const w = (worker ??= new Worker(new URL('./identify.worker.ts', import.meta.url), { type: 'module' }))
  const id = nextId++
  try {
    return await new Promise<Guess[]>((resolve, reject) => {
      w.addEventListener('message', function listen(e: MessageEvent<FromWorker>) {
        const m = e.data
        if (m.type === 'progress') return onProgress(Math.min(1, m.bytes / DOWNLOAD_BYTES))
        if (m.id !== id) return
        w.removeEventListener('message', listen)
        if (m.type === 'guesses') resolve(m.guesses)
        else reject(new Error(m.reason))
      })
      w.addEventListener('error', () => reject(new Error('The helper stopped')), { once: true })
      w.postMessage({ id, views, base: new URL(MODEL_FOLDER, document.baseURI).href } satisfies ToWorker)
    })
  } catch (e) {
    stopHelper()
    throw e
  } finally {
    clearTimeout(idle)
    idle = window.setTimeout(stopHelper, 60_000)
  }
}
