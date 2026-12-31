import { useEffect, useRef, useState } from 'react'
import { getPicture } from './db'
import { useStore } from './store'
import type { Photo } from './types'

const thumbUrls = new Map<string, Promise<string>>()

const toUrl = async (size: 'fulls' | 'thumbs', id: string) => {
  const bytes = await getPicture(size, id)
  if (!bytes) throw new Error('missing photo')
  return URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }))
}

function thumbUrl(id: string) {
  let url = thumbUrls.get(id)
  if (!url) {
    url = toUrl('thumbs', id)
    url.catch(() => thumbUrls.delete(id))
    thumbUrls.set(id, url)
  }
  return url
}

export function Thumb({ photo, alt = '' }: { photo: Photo; alt?: string }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    let live = true
    thumbUrl(photo.id).then((u) => live && setSrc(u), () => {})
    return () => { live = false }
  }, [photo.id])
  return <span className="thumb">{src && <img src={src} alt={alt} />}</span>
}

const Camera = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 7.5h3.2L9 5h6l1.8 2.5H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8.5a1 1 0 0 1 1-1Z" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
)

/** On an iPhone this offers "Take Photo" as well as the photo library. */
export function AddPhotoButton({ ownerId, label, text }: { ownerId: string; label: string; text?: string }) {
  const { addPhotos } = useStore()
  const [progress, setProgress] = useState('')
  return (
    <label className={`add-photo ${text ? 'wide' : ''}`} aria-busy={!!progress}>
      <input
        type="file" accept="image/*" multiple aria-label={label} disabled={!!progress}
        onChange={async (e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (!files.length) return
          await addPhotos(ownerId, files, (n) => setProgress(`${n} of ${files.length}`))
          setProgress('')
        }}
      />
      {progress ? <span className="saving">{text ? `Saving ${progress}` : 'Saving'}</span> : <><Camera />{text && <span>{text}</span>}</>}
    </label>
  )
}

export function PhotoStrip({ ownerId, of }: { ownerId: string; of: string }) {
  const { photos } = useStore()
  const mine = photos.filter((p) => p.ownerId === ownerId)
  const [open, setOpen] = useState<string | null>(null)
  return (
    <div className="strip">
      <AddPhotoButton ownerId={ownerId} label={`Add photos of ${of}`} text="Add photos" />
      {mine.map((p, n) => (
        <button type="button" key={p.id} aria-label={`Open photo ${n + 1} of ${of}`} onClick={() => setOpen(p.id)}><Thumb photo={p} /></button>
      ))}
      {open && <Viewer photos={mine} start={open} of={of} onClose={() => setOpen(null)} />}
    </div>
  )
}

/** Full-screen photos. Swipe sideways for the next one. */
export function Viewer({ photos, start, of, onClose }: { photos: Photo[]; start: string; of: string; onClose: () => void }) {
  const { removePhoto } = useStore()
  const dialog = useRef<HTMLDialogElement>(null)
  const reel = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(() => Math.max(0, photos.findIndex((p) => p.id === start)))
  const now = Math.min(at, photos.length - 1)

  useEffect(() => {
    const d = dialog.current!
    if (!d.open) d.showModal()
    reel.current!.scrollLeft = at * reel.current!.clientWidth
    return () => d.close()
    // Only when it opens
  }, [])

  useEffect(() => {
    if (!photos.length) onClose()
  }, [photos.length, onClose])

  const slide = (to: number) => reel.current?.scrollTo({ left: to * reel.current.clientWidth, behavior: 'smooth' })
  return (
    <dialog ref={dialog} className="viewer" aria-label={`Photos of ${of}`} onCancel={(e) => { e.preventDefault(); onClose() }}>
      <div className="viewer-bar">
        <button type="button" onClick={onClose}>Close</button>
        <span>{photos.length > 1 && `${now + 1} of ${photos.length}`}</span>
        <button type="button" onClick={async () => {
          const p = photos[now]
          if (p && (await removePhoto(p.id))) onClose()
        }}>Delete</button>
      </div>
      <div ref={reel} className="reel" onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {photos.map((p, n) => <Slide key={p.id} photo={p} near={Math.abs(n - now) <= 1} alt={`${of}, photo ${n + 1}`} />)}
      </div>
      {photos.length > 1 && (
        <div className="viewer-bar">
          <button type="button" disabled={now === 0} onClick={() => slide(now - 1)}>Previous</button>
          <button type="button" disabled={now === photos.length - 1} onClick={() => slide(now + 1)}>Next</button>
        </div>
      )}
    </dialog>
  )
}

function Slide({ photo, near, alt }: { photo: Photo; near: boolean; alt: string }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    if (!near) return
    let live = true
    let url = ''
    toUrl('fulls', photo.id).then((u) => {
      url = u
      if (live) setSrc(u)
      else URL.revokeObjectURL(u)
    }, () => {})
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
      setSrc('')
    }
  }, [photo.id, near])
  return <div className="slide">{src && <img src={src} alt={alt} />}</div>
}
