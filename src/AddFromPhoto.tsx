import { useEffect, useRef, useState } from 'react'
import { DOWNLOAD_BYTES, helperSaved, identify, SURE, type Guess, type Spot } from './identify'
import { shrink } from './photos'
import { useStore } from './store'
import type { NewPhoto } from './types'
import { Icon } from './ui'

const capital = (s: string) => s[0].toUpperCase() + s.slice(1)

/** Photo first: take a picture, and the app suggests what to call it. */
export function AddFromPhoto({ toteId, primary }: { toteId: string; primary: boolean }) {
  const [files, setFiles] = useState<File[]>([])
  return (
    <>
      <label className={`btn file-btn ${primary ? 'primary' : 'quiet'}`}>
        <Icon name="camera" />
        <span>Add from photo</span>
        <input type="file" accept="image/*" multiple onChange={(e) => {
          setFiles([...(e.target.files ?? [])])
          e.target.value = ''
        }} />
      </label>
      {files.length > 0 && <NamePhotos toteId={toteId} files={files} onClose={() => setFiles([])} />}
    </>
  )
}

type Stage = 'opening' | 'ask' | 'looking' | 'guessed' | 'manual' | 'failed' | 'unreadable'

function NamePhotos({ toteId, files, onClose }: { toteId: string; files: File[]; onClose: () => void }) {
  const { addPhotoItem, notify } = useStore()
  const dialog = useRef<HTMLDialogElement>(null)
  const run = useRef(0)
  const useHelper = useRef(true)
  const [at, setAt] = useState(0)
  const [added, setAdded] = useState(0)
  const [stage, setStage] = useState<Stage>('opening')
  const [photo, setPhoto] = useState<NewPhoto | null>(null)
  const [src, setSrc] = useState('')
  const [progress, setProgress] = useState(0)
  const [guesses, setGuesses] = useState<Guess[]>([])
  const [name, setName] = useState('')
  const typed = useRef(false)
  const [spot, setSpot] = useState<Spot | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const d = dialog.current!
    if (!d.open) d.showModal()
    return () => d.close()
  }, [])

  const look = async (p: NewPhoto, at?: Spot) => {
    const mine = ++run.current
    setStage('looking')
    setProgress(0)
    try {
      const found = await identify(p.full, (n) => mine === run.current && setProgress(n), at)
      if (mine !== run.current) return
      setGuesses(found)
      if (!typed.current) setName(found[0].chance >= SURE ? capital(found[0].name) : '')
      setStage('guessed')
    } catch {
      if (mine === run.current) setStage('failed')
    }
  }

  // Open each picture in turn.
  useEffect(() => {
    const mine = ++run.current
    let url = ''
    setStage('opening')
    setPhoto(null)
    setGuesses([])
    setName('')
    setSpot(null)
    typed.current = false
    ;(async () => {
      try {
        const p = await shrink(files[at], '')
        if (mine !== run.current) return
        url = URL.createObjectURL(new Blob([p.full], { type: 'image/jpeg' }))
        setPhoto(p)
        setSrc(url)
        const saved = await helperSaved()
        if (mine !== run.current) return
        if (!useHelper.current) setStage('manual')
        else if (saved) look(p)
        else setStage('ask')
      } catch {
        if (mine === run.current) setStage('unreadable')
      }
    })()
    return () => {
      run.current++
      if (url) URL.revokeObjectURL(url)
    }
  }, [at, files])

  const finish = (count: number) => {
    onClose()
    if (count) notify(count === 1 ? 'Item added' : `Added ${count} items`)
  }
  const next = (count: number) => {
    setAdded(count)
    if (at + 1 >= files.length) return finish(count)
    // Clear the old photo in the same step, so its suggestions never show beside the new one.
    setStage('opening')
    setPhoto(null)
    setGuesses([])
    setAt(at + 1)
  }
  const sure = guesses.length > 0 && guesses[0].chance >= SURE
  const canShare = photo && navigator.canShare?.({ files: [new File([], 'item.jpg', { type: 'image/jpeg' })] })

  return (
    <dialog ref={dialog} className="namer" aria-label="Name this item" onCancel={(e) => { e.preventDefault(); finish(added) }}>
      <div className="bar">
        <button type="button" className="round dashed" aria-label="Close" onClick={() => finish(added)}><Icon name="close" /></button>
        <h1>{files.length > 1 ? `Photo ${at + 1} of ${files.length}` : 'New item'}</h1>
        <div className="bar-end" />
      </div>
      <div className="namer-body">
        <div className="namer-photo">
          {photo && (
            <span className="tap-area">
              <img src={src} alt="The item you photographed" onClick={(e) => {
                if (stage !== 'guessed' && stage !== 'looking') return
                const box = e.currentTarget.getBoundingClientRect()
                const at = { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height }
                setSpot(at)
                look(photo, at)
              }} />
              {spot && <i className="spot" style={{ left: `${spot.x * 100}%`, top: `${spot.y * 100}%` }} />}
            </span>
          )}
        </div>
        {stage === 'guessed' && <p className="hint tap-hint">{spot ? 'Still not right? Tap a different spot.' : 'Not right? Tap the item in the photo.'}</p>}

        {stage === 'ask' && photo && (
          <section className="tint-pink panel">
            <h2>Get help naming things?</h2>
            <p>The photo helper is free and works on your phone, so your photos stay private. It’s a one-time download of about {Math.round(DOWNLOAD_BYTES / 1e6)} MB, best on Wi-Fi.</p>
            <button className="btn primary" onClick={() => look(photo)}>Download the helper</button>
            <button className="btn quiet" onClick={() => { useHelper.current = false; setStage('manual') }}>I’ll type the name</button>
          </section>
        )}
        {stage === 'unreadable' && (
          <section className="panel tint-plain">
            <h2>That picture couldn’t be opened</h2>
            <button className="btn primary" onClick={() => next(added)}>{at + 1 < files.length ? 'Next photo' : 'Close'}</button>
          </section>
        )}
        {(stage === 'looking' || stage === 'guessed' || stage === 'manual' || stage === 'failed') && photo && (
          <form className="form" onSubmit={async (e) => {
            e.preventDefault()
            if (!name.trim() || busy) return
            setBusy(true)
            const ok = await addPhotoItem(toteId, name.trim(), photo)
            setBusy(false)
            if (ok) next(added + 1)
            else onClose()
          }}>
            <h2 role="status">
              {stage === 'looking' && (progress > 0 && progress < 1 ? `Getting the helper ready: ${Math.round(progress * 100)}%` : 'Looking at your photo…')}
              {stage === 'guessed' && (sure ? `Looks like: ${guesses[0].name}` : 'Is it one of these?')}
              {stage === 'manual' && 'What is it?'}
              {stage === 'failed' && 'The helper couldn’t start. You can type the name.'}
            </h2>
            {stage === 'guessed' && (
              <div className="chips wrap" role="group" aria-label="Suggested names">
                {guesses.map((g) => {
                  const n = capital(g.name)
                  return <button type="button" key={g.name} className="chip" aria-pressed={name === n} onClick={() => { typed.current = true; setName(n) }}>{n}</button>
                })}
              </div>
            )}
            <label htmlFor="photo-name">Name</label>
            <input id="photo-name" value={name} onChange={(e) => { typed.current = e.target.value !== ''; setName(e.target.value) }} autoComplete="off" maxLength={200} placeholder="Pick one above or type your own" />
            <button className="btn primary" disabled={!name.trim() || busy}>Add to tote</button>
            <div className="namer-more">
              {files.length > 1 && <button type="button" onClick={() => next(added)}>Skip</button>}
              {canShare && (
                <button type="button" onClick={() => {
                  navigator.share({ files: [new File([photo.full], 'item.jpg', { type: 'image/jpeg' })] }).catch(() => {})
                }}>Share photo to another app</button>
              )}
            </div>
          </form>
        )}
      </div>
    </dialog>
  )
}
