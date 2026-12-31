// Change the folder name (v1, v2...) whenever the model files change.
const MODEL_FOLDER = 'model/v1/'
export const MODEL_CACHE = 'tote-finder-model-v1'
/** Rough download size, for the progress display. */
export const DOWNLOAD_BYTES = 60_500_000

export interface Guess {
  name: string
  /** 0 to 1. Above SURE, the first guess is nearly always right. */
  chance: number
}
export const SURE = 0.6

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

let worker: Worker | null = null
let nextId = 1
let idle = 0

/** Frees the memory the helper uses. */
export function stopHelper() {
  worker?.terminate()
  worker = null
}

const VIEW = 224

/** Two looks at the photo: its middle, and all of it. Long, thin things need the second. */
async function toViews(picture: ArrayBuffer): Promise<Uint8ClampedArray[]> {
  const url = URL.createObjectURL(new Blob([picture], { type: 'image/jpeg' }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const { naturalWidth: w, naturalHeight: h } = img
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = VIEW
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.imageSmoothingQuality = 'high'
    const draw = (side: number) => {
      const k = VIEW / side
      ctx.drawImage(img, (VIEW - w * k) / 2, (VIEW - h * k) / 2, w * k, h * k)
      return ctx.getImageData(0, 0, VIEW, VIEW).data
    }
    // Fill the space around the whole photo with its usual edge color.
    ctx.drawImage(img, 0, 0, 32, 32)
    const small = ctx.getImageData(0, 0, 32, 32).data
    const edge = [...Array(1024).keys()].filter((i) => i < 32 || i >= 992 || i % 32 === 0 || i % 32 === 31)
    const middle = (c: number) => edge.map((i) => small[i * 4 + c]).sort((a, b) => a - b)[edge.length >> 1]
    ctx.fillStyle = `rgb(${middle(0)} ${middle(1)} ${middle(2)})`
    ctx.fillRect(0, 0, VIEW, VIEW)
    const whole = draw(Math.max(w, h))
    return [whole, draw(Math.min(w, h))]
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function identify(picture: ArrayBuffer, onProgress: (share: number) => void): Promise<Guess[]> {
  const views = await toViews(picture)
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
