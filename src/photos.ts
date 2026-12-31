import type { NewPhoto } from './types'

const FULL_SIDE = 1600
const THUMB_SIDE = 600

function openImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('This picture could not be read'))
    }
    img.src = url
  })
}

async function draw(img: HTMLImageElement, side: number, quality: number): Promise<ArrayBuffer> {
  const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', quality))
  // Hand the memory back at once: iPhones limit how much canvases may use.
  canvas.width = canvas.height = 0
  if (!blob) throw new Error('This picture could not be shrunk')
  return blob.arrayBuffer()
}

/** Shrinks a camera photo. Redrawing it also drops hidden details such as GPS location. */
export async function shrink(file: Blob, ownerId: string): Promise<NewPhoto> {
  const img = await openImage(file)
  try {
    const full = await draw(img, FULL_SIDE, 0.8)
    const thumb = await draw(img, THUMB_SIDE, 0.75)
    return { photo: { id: crypto.randomUUID(), ownerId, createdAt: Date.now() }, full, thumb }
  } finally {
    URL.revokeObjectURL(img.src)
  }
}
