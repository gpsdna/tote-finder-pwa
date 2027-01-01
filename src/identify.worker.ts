/*
 * Recognises what's in a photo, entirely on the phone. Runs in the background so the
 * screen stays responsive. The model is Google's SigLIP 2 (open source, Apache 2.0 licence).
 */
import * as ort from 'onnxruntime-web/wasm'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { MODEL_CACHE, VIEW, type FromWorker, type ToWorker } from './identify'

const send = (m: FromWorker) => postMessage(m)

/** Downloads once, then always reads the copy kept on the phone. */
async function getFile(url: string, onBytes: (n: number) => void): Promise<ArrayBuffer> {
  const cache = await caches.open(MODEL_CACHE).catch(() => null)
  const saved = await cache?.match(url)
  if (saved) {
    const bytes = await saved.arrayBuffer()
    onBytes(bytes.byteLength)
    return bytes
  }
  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error(`Download failed: ${res.status}`)
  const parts: Uint8Array<ArrayBuffer>[] = []
  const reader = res.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    onBytes(value.length)
  }
  const blob = new Blob(parts)
  await cache?.put(url, new Response(blob)).catch(() => {})
  return blob.arrayBuffer()
}

interface Labels {
  /** Everyday names first, then the special ones. */
  names: string[]
  common: number
  scale: number
}
/** How much better a special name must fit than an everyday one. */
const HANDICAP = 0.015

async function start(base: string) {
  const at = (name: string) => new URL(name, base).href
  let got = 0
  const onBytes = (n: number) => send({ type: 'progress', bytes: (got += n) })
  const [model, table, names, wasm] = await Promise.all([
    getFile(at('vision.onnx'), onBytes),
    getFile(at('labels.bin'), onBytes),
    getFile(at('labels.json'), onBytes),
    getFile(new URL(wasmUrl, self.location.href).href, onBytes),
  ])
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmBinary = wasm
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] })
  return { session, table: new Int8Array(table), labels: JSON.parse(new TextDecoder().decode(names)) as Labels }
}

const SIZE = VIEW
let ready: ReturnType<typeof start> | null = null

async function describe(session: ort.InferenceSession, pixels: Uint8ClampedArray) {
  const input = new Float32Array(3 * SIZE * SIZE)
  for (let i = 0; i < SIZE * SIZE; i++) {
    for (let c = 0; c < 3; c++) input[c * SIZE * SIZE + i] = pixels[i * 4 + c] / 127.5 - 1
  }
  const out = await session.run({ image: new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]) })
  return out.embedding.data as Float32Array
}

async function identify(views: Uint8ClampedArray[], base: string) {
  ready ??= start(base)
  const { session, table, labels } = await ready
  const photo = new Float32Array(await describe(session, views[0]))
  for (const view of views.slice(1)) (await describe(session, view)).forEach((v, k) => (photo[k] += v))
  const length = Math.hypot(...photo)
  photo.forEach((v, k) => (photo[k] = v / length))
  const width = photo.length
  const scores = labels.names.map((name, n) => {
    let dot = 0
    let size = 0
    for (let k = 0; k < width; k++) {
      const v = table[n * width + k]
      dot += v * photo[k]
      size += v * v
    }
    return { name, score: labels.scale * (dot / Math.sqrt(size) - (n < labels.common ? 0 : HANDICAP)) }
  })
  scores.sort((a, b) => b.score - a.score)
  const total = scores.reduce((sum, s) => sum + Math.exp(s.score - scores[0].score), 0)
  return scores.slice(0, 8).map((s) => ({ name: s.name, chance: Math.exp(s.score - scores[0].score) / total }))
}

addEventListener('message', async (e: MessageEvent<ToWorker>) => {
  const { id, views, base } = e.data
  try {
    send({ type: 'guesses', id, guesses: await identify(views, base) })
  } catch (err) {
    ready = null
    send({ type: 'failed', id, reason: String(err) })
  }
})
