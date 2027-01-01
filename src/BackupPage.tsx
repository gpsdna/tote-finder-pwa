import { useEffect, useState } from 'react'
import { BackupError, fileDate, handOver, makeBackup, makeCsv, readBackup, restoreBackup } from './backup'
import { setMeta } from './db'
import { installed } from './Install'
import { useOffline } from './offline'
import { useStore } from './store'
import { Deco, NavBar, plural } from './ui'

const niceDate = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
const niceSize = (n: number) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1)} MB`)
const percent = (n: number) => `${Math.round(n * 100)}%`
const summary = (d: { totes: unknown[]; items: unknown[]; photos: unknown[] }) =>
  `${plural(d.totes.length, 'tote')}, ${plural(d.items.length, 'item')} and ${plural(d.photos.length, 'photo')}`

export function BackupPage() {
  const store = useStore()
  const { totes, items, photos, lastBackup, reload, notify } = store
  const [ready, setReady] = useState<Awaited<ReturnType<typeof makeBackup>> | null>(null)
  const [found, setFound] = useState<{ file: File; manifest: Awaited<ReturnType<typeof readBackup>> } | null>(null)
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')

  const run = async (label: string, job: () => Promise<void>, fallback: string) => {
    setBusy(label)
    setProblem('')
    try {
      await job()
    } catch (e) {
      const full = e instanceof DOMException && e.name === 'QuotaExceededError'
      setProblem(full ? 'Your phone is out of space. Nothing was changed.' : e instanceof BackupError ? e.message : fallback)
    }
    setBusy('')
  }

  return (
    <>
      <header className="home-head"><h1>Backup</h1></header>
      <main className="backup">
        {problem && <p className="problem" role="alert">{problem}</p>}
        {busy && <p className="busy" role="status">{busy}</p>}

        <section className="tint-yellow">
          <Deco n={2} />
          <h2>Back up</h2>
          <p>
            Your totes live only on this phone. A backup puts everything in one file you can keep
            in iCloud Drive{totes.length > 0 && `: ${summary(store)}`}.
          </p>
          <p><strong>{lastBackup ? `Last backup: ${niceDate(lastBackup)}` : 'Not backed up yet'}</strong></p>
          {ready ? (
            <>
              <button className="btn primary" disabled={!!busy} onClick={() => run('', async () => {
                if (!(await handOver(ready.file))) return
                await setMeta('lastBackup', ready.exportedAt)
                await reload()
                setReady(null)
                notify('Backup done. Check that it’s in Files.')
              }, 'The backup couldn’t be saved. Please try again.')}>
                Save the file ({niceSize(ready.file.size)})
              </button>
              <p className="hint">On iPhone, choose “Save to Files”, then iCloud Drive.</p>
            </>
          ) : (
            <button className="btn primary" disabled={!totes.length || !!busy} onClick={() => run('Getting your backup ready', async () => {
              setReady(await makeBackup(store, (n) => setBusy(`Getting your backup ready: ${percent(n)}`)))
            }, 'The backup couldn’t be made. Please try again.')}>
              Make a backup
            </button>
          )}
        </section>

        <section className="tint-blue">
          <Deco n={1} />
          <h2>Restore</h2>
          {found ? (
            <>
              <p>
                This backup from <strong>{niceDate(found.manifest.exportedAt)}</strong> has {summary(found.manifest)}.
              </p>
              {totes.length > 0 && (
                <p>Restoring it <strong>replaces</strong> the {summary({ totes, items, photos })} on this phone now. This can’t be undone.</p>
              )}
              <button className="btn primary" disabled={!!busy} onClick={() => run('Restoring', async () => {
                await restoreBackup(found.file, found.manifest, (n) => setBusy(`Restoring: ${percent(n)}. Keep the app open.`))
                await reload()
                setFound(null)
                setReady(null)
                notify(`Restored ${summary(found.manifest)}`)
              }, 'The restore didn’t finish. Nothing was changed.')}>
                {totes.length ? 'Replace with this backup' : 'Restore this backup'}
              </button>
              <button className="btn quiet" disabled={!!busy} onClick={() => setFound(null)}>Cancel</button>
            </>
          ) : (
            <>
              <p>Choose a backup file. You’ll see what’s in it before anything changes.</p>
              <label className="btn quiet file-btn">
                Choose a backup file
                <input type="file" disabled={!!busy} onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) run('Checking the file', async () => setFound({ file, manifest: await readBackup(file) }), 'That file couldn’t be opened.')
                }} />
              </label>
            </>
          )}
        </section>

        <section className="tint-plain">
          <Deco n={0} />
          <h2>Item list</h2>
          <p>A CSV file you can open in Numbers or Excel. It can’t be used to restore.</p>
          <button className="btn quiet" disabled={!items.length || !!busy} onClick={() => run('', async () => {
            await handOver(new File([makeCsv(totes, items)], `tote-finder-items-${fileDate()}.csv`, { type: 'text/csv' }))
          }, 'The list couldn’t be saved. Please try again.')}>
            Export item list
          </button>
        </section>

        <PhoneStatus />
      </main>
      <NavBar at="backup" />
    </>
  )
}

/** Plain facts about how safely the app is set up on this phone. */
function PhoneStatus() {
  const { saved } = useOffline()
  const [kept, setKept] = useState(false)
  useEffect(() => {
    navigator.storage?.persisted?.().then(setKept, () => {})
  }, [])
  const lines: [boolean, string, string][] = [
    [installed, 'Opened from your Home Screen', 'Not opened from your Home Screen'],
    [saved, 'Works with no signal', 'Not saved for use with no signal yet'],
    [kept, 'Your phone has agreed to keep your totes', 'Your phone hasn’t promised to keep your totes, so back up often'],
  ]
  return (
    <section className="tint-plain">
      <h2>On this phone</h2>
      <ul className="status">
        {lines.map(([ok, yes, no]) => <li key={yes} className={ok ? 'ok' : ''}>{ok ? yes : no}</li>)}
      </ul>
    </section>
  )
}
