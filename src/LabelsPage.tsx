import { useEffect, useMemo, useRef, useState } from 'react'
import { handOver } from './backup'
import {
  drawRollLabel, drawSheet, labelsPdf, PAPER_ASPECT, perPage, rollLabels, usualPaper, type LabelSize, type Paper, type RollSize,
} from './labels'
import { go } from './router'
import { useStore } from './store'
import type { Tote } from './types'
import { NavBar, plural } from './ui'

function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: [T, string][]; onChange: (v: T) => void
}) {
  return (
    <div className="choice">
      <span>{label}</span>
      <div className="chips" role="group" aria-label={label}>
        {options.map(([v, text]) => (
          <button key={v} className="chip" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>
        ))}
      </div>
    </div>
  )
}

export function LabelsPage({ only }: { only?: string }) {
  const { totes, notify } = useStore()
  const [skip, setSkip] = useState(() => new Set(only ? totes.filter((t) => t.id !== only).map((t) => t.id) : []))
  const [printer, setPrinter] = useState<'niimbot' | 'paper'>('niimbot')
  const [roll, setRoll] = useState<RollSize>('50x30')
  const niimbot = printer === 'niimbot'
  const [size, setSize] = useState<LabelSize>('large')
  const [paper, setPaper] = useState<Paper>(usualPaper)
  const [made, setMade] = useState<{ files: File[]; key: unknown } | null>(null)
  const [failed, setFailed] = useState(false)
  const chosen = useMemo(() => totes.filter((t) => !skip.has(t.id)), [totes, skip])
  // Changes whenever the labels would, so an out-of-date file is never offered.
  const key = useMemo(() => ({ chosen, niimbot, roll, paper, size }), [chosen, niimbot, roll, paper, size])
  const files = made?.key === key ? made.files : null
  const pages = Math.ceil(chosen.length / perPage(size))

  // Have the file ready before the tap: iPhones only open the share sheet straight away.
  useEffect(() => {
    let live = true
    setFailed(false)
    if (!chosen.length) return
    const wait = setTimeout(() => {
      (niimbot ? rollLabels(chosen, roll) : labelsPdf(chosen, paper, size).then((f) => [f])).then((f) => live && setMade({ files: f, key }), () => live && setFailed(true))
    }, 250)
    return () => {
      live = false
      clearTimeout(wait)
    }
  }, [key])

  const toggle = (id: string) => setSkip((old) => {
    const next = new Set(old)
    if (!next.delete(id)) next.add(id)
    return next
  })

  return (
    <>
      <header className="home-head"><h1>Labels</h1></header>
      <main>
        {totes.length === 0 ? (
          <div className="empty">
            <h2>No totes to label yet</h2>
            <p>Add a tote first, then print a label for it here.</p>
            <button className="btn primary" onClick={() => go('new')}>Add your first tote</button>
          </div>
        ) : (
          <>
            <p className="lead">Stick one on each tote, then use Scan to open it.</p>
            <Choice label="Print with" value={printer} onChange={setPrinter} options={[['niimbot', 'NIIMBOT B1'], ['paper', 'Paper printer']]} />
            {niimbot ? (
              <Choice label="Label size in mm" value={roll} onChange={setRoll} options={[['50x30', '50 × 30'], ['40x30', '40 × 30'], ['50x50', '50 × 50']]} />
            ) : <>
            <Choice label="Size" value={size} onChange={setSize} options={[['large', 'Large, 6 a page'], ['small', 'Small, 15 a page']]} />
            <Choice label="Paper" value={paper} onChange={setPaper} options={[['letter', 'Letter'], ['a4', 'A4']]} />
            </>}
            {totes.length > 1 && (
              <section className="pick">
                <div className="list-head">
                  <h2>Totes</h2>
                  <button className="link" onClick={() => setSkip(new Set(chosen.length === totes.length ? totes.map((t) => t.id) : []))}>
                    {chosen.length === totes.length ? 'Choose none' : 'Choose all'}
                  </button>
                </div>
                <div className="chips wrap">
                  {totes.map((t) => (
                    <button key={t.id} className="chip" aria-pressed={!skip.has(t.id)} onClick={() => toggle(t.id)}>
                      {t.number}{t.name && ` ${t.name}`}
                    </button>
                  ))}
                </div>
              </section>
            )}
            {chosen.length > 0 && (niimbot
              ? <RollPreview totes={chosen} size={roll} />
              : <Preview totes={chosen.slice(0, perPage(size))} paper={paper} size={size} />)}
            <button className="btn primary" disabled={!files} onClick={async () => {
              if (files && (await handOver(files)) && !navigator.canShare?.({ files })) notify('Labels downloaded')
            }}>
              {!chosen.length ? 'Choose a tote' : files || failed ? niimbot ? `Save ${plural(chosen.length, 'label picture')}` : `Print ${plural(chosen.length, 'label')} (${plural(pages, 'page')})` : 'Getting labels ready'}
            </button>
            {failed
              ? <p className="problem" role="alert">The labels couldn’t be made. Try choosing fewer totes.</p>
              : niimbot ? (
                <ol className="steps">
                  <li>Tap the button above, then choose <strong>Save Image</strong>. They go to your Photos.</li>
                  <li>In the NIIMBOT app, start a new label of <strong>{roll.replace('x', ' × ')} mm</strong>.</li>
                  <li>Add a picture from your photos, and stretch it to fill the whole label.</li>
                  <li>Print one and try Scan on it before printing the rest.</li>
                </ol>
              ) : <p className="hint">On iPhone, choose “Print”. No printer? Choose “Save to Files” and print it later.</p>}
          </>
        )}
      </main>
      <NavBar at="labels" />
    </>
  )
}

function RollPreview({ totes, size }: { totes: Tote[]; size: RollSize }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let live = true
    const draw = () => live && box.current?.replaceChildren(...totes.slice(0, 12).map((t) => drawRollLabel(t, size)))
    draw()
    document.fonts?.ready.then(draw)
    return () => { live = false }
  }, [totes, size])
  return <div ref={box} className={`rolls ${totes.length === 1 ? 'single' : ''}`} role="img" aria-label="Preview of the labels" />
}

function Preview({ totes, paper, size }: { totes: Tote[]; paper: Paper; size: LabelSize }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let live = true
    const draw = () => live && box.current?.replaceChildren(drawSheet(totes, paper, size, 4))
    draw()
    document.fonts?.ready.then(draw)
    return () => { live = false }
  }, [totes, paper, size])
  return <div ref={box} className="sheet" role="img" aria-label="Preview of the first page" style={{ aspectRatio: PAPER_ASPECT(paper) }} />
}
