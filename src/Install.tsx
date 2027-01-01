import { useState } from 'react'
import { go } from './router'
import { useStore } from './store'
import { Deco } from './ui'

const onIPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const installed = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

let hidden = false

/** On an iPhone, how to put the app on the Home Screen. It keeps its own storage there, so this comes first. */
export function InstallCard() {
  const { totes } = useStore()
  const [gone, setGone] = useState(hidden)
  if (!onIPhone || installed || gone) return null
  return (
    <aside className="install tint-blue">
      <Deco n={1} />
      <h2>Put this on your Home Screen first</h2>
      <p>
        {totes.length
          ? 'The Home Screen app starts empty. To bring these totes along, make a backup here, then restore it there.'
          : 'The Home Screen app keeps its own totes, so add yours there, not here.'}
      </p>
      <ol>
        <li>In Safari, tap <strong>Share</strong>. If you don’t see it, tap <strong>•••</strong> first.</li>
        <li>Tap <strong>Add to Home Screen</strong>. It may be under <strong>More</strong>.</li>
        <li>Leave <strong>Open as Web App</strong> on if you see it, then tap <strong>Add</strong>.</li>
      </ol>
      <div>
        {totes.length > 0 && <button className="btn primary" onClick={() => go('backup')}>Make a backup</button>}
        <button className="btn quiet" onClick={() => { hidden = true; setGone(true) }}>Not now</button>
      </div>
    </aside>
  )
}
