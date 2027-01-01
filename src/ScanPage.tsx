import { useEffect, useRef, useState } from 'react'
import { readLabelCode } from './labels'
import { go } from './router'
import { findCode, readerReady } from './scan'
import { useStore } from './store'
import { Header, Icon } from './ui'

type Trouble = 'blocked' | 'none' | 'busy' | 'offline'
const TROUBLE: Record<Trouble, [string, string]> = {
  blocked: ['The camera is switched off for this app', 'On your iPhone, open Settings, then Apps, then Safari, then Camera, and choose Ask or Allow. Then come back and try again.'],
  none: ['No camera found', 'You can choose a photo of the label instead.'],
  busy: ['The camera didn’t start', 'Close any other app that’s using it, then try again.'],
  offline: ['The scanner didn’t load', 'Check your connection, then try again.'],
}

export function ScanPage() {
  const { totes } = useStore()
  const video = useRef<HTMLVideoElement>(null)
  const track = useRef<MediaStreamTrack | null>(null)
  const [message, setMessage] = useState('')
  const [trouble, setTrouble] = useState<Trouble | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [hasLight, setHasLight] = useState(false)
  const [light, setLight] = useState(false)
  const done = useRef(false)

  /** Opens the tote, or explains why it can't. */
  const use = (text: string) => {
    if (done.current) return
    const id = readLabelCode(text)
    const tote = totes.find((t) => t.id.toLowerCase() === id)
    if (tote) {
      done.current = true
      go(`tote/${tote.id}`, true)
    } else {
      setMessage(id ? 'That tote isn’t in this app. It may have been deleted.' : 'That code isn’t a Tote Finder label.')
    }
  }
  const latest = useRef(use)
  latest.current = use

  useEffect(() => {
    let live = true
    let timer = 0
    let turn = 0
    let stream: MediaStream | null = null
    done.current = false

    const look = async () => {
      const v = video.current
      if (!live || !v || done.current) return
      if (v.readyState >= 2 && v.videoWidth) {
        const text = await findCode(v, v.videoWidth, v.videoHeight, turn++ % 2 ? 620 : 960).catch(() => null)
        if (!live || !stream) return
        if (text) latest.current(text)
      }
      timer = window.setTimeout(look, 90)
    }
    const stop = () => {
      clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
      stream = track.current = null
      setHasLight(false)
      setLight(false)
    }
    const start = async () => {
      setTrouble(null)
      if (!navigator.mediaDevices?.getUserMedia) return setTrouble('none')
      readerReady().catch(() => {
        if (!live) return
        stop()
        setTrouble('offline')
      })
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        })
        if (!live || document.hidden) return s.getTracks().forEach((t) => t.stop())
        stream = s
        track.current = s.getVideoTracks()[0]
        setHasLight('torch' in (track.current.getCapabilities?.() ?? {}))
        const v = video.current!
        v.srcObject = s
        await v.play()
        clearTimeout(timer)
        look()
      } catch (e) {
        if (!live) return
        const name = e instanceof DOMException ? e.name : ''
        if (name === 'AbortError') return
        stop()
        setTrouble(name === 'NotAllowedError' || name === 'SecurityError' ? 'blocked' : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'none' : 'busy')
      }
    }
    // Let go of the camera when the app is in the background.
    const onSwitch = () => {
      if (document.hidden) stop()
      else if (!stream) start()
    }
    start()
    document.addEventListener('visibilitychange', onSwitch)
    return () => {
      live = false
      stop()
      document.removeEventListener('visibilitychange', onSwitch)
    }
  }, [attempt])

  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => setMessage(''), 4000)
    return () => clearTimeout(t)
  }, [message])

  const fromPhoto = async (file: File) => {
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      let text: string | null = null
      for (const size of [1200, 2400, 700]) text ??= await findCode(img, img.naturalWidth, img.naturalHeight, size, true)
      if (text) use(text)
      else setMessage('No label found in that photo. Try a closer, sharper one.')
    } catch {
      setMessage('That picture couldn’t be opened.')
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  return (
    <>
      <Header title="Scan a label" fallback="" />
      <main className="scan">
        {trouble ? (
          <section className="panel tint-pink">
            <h2>{TROUBLE[trouble][0]}</h2>
            <p>{TROUBLE[trouble][1]}</p>
            <button className="btn primary" onClick={() => setAttempt(attempt + 1)}>Try again</button>
          </section>
        ) : (
          <div className="finder">
            <video ref={video} playsInline muted autoPlay aria-label="Camera view" />
            <i className="frame" />
            {hasLight && (
              <button className="chip light" aria-pressed={light} onClick={() => {
                const next = !light
                track.current?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] }).then(() => setLight(next), () => setHasLight(false))
              }}>{light ? 'Light off' : 'Light on'}</button>
            )}
          </div>
        )}
        <p className="scan-note" role="status">{message || (!trouble && 'Point the camera at a tote’s label.')}</p>
        <label className="btn quiet file-btn">
          <Icon name="camera" />
          <span>Use a photo instead</span>
          <input type="file" accept="image/*" onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) fromPhoto(file)
          }} />
        </label>
      </main>
    </>
  )
}
