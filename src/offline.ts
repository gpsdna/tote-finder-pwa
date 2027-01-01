import { useSyncExternalStore } from 'react'

/** Whether the app is saved for use with no signal, and whether a newer one is waiting. */
interface State { saved: boolean; update: boolean }
let state: State = { saved: false, update: false }
const listeners = new Set<() => void>()
const set = (change: Partial<State>) => {
  state = { ...state, ...change }
  listeners.forEach((l) => l())
}
export const useOffline = () => useSyncExternalStore((l) => {
  listeners.add(l)
  return () => listeners.delete(l)
}, () => state)

let registration: ServiceWorkerRegistration | undefined
let asked = false

/** Switches to the waiting version. Saved totes and photos aren't touched. */
export function applyUpdate() {
  asked = true
  if (registration?.waiting) registration.waiting.postMessage('update')
  else window.location.reload()
}

export async function startOffline() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const sw = navigator.serviceWorker
  let had = !!sw.controller
  sw.addEventListener('controllerchange', () => {
    if (!had) {
      had = true
      return
    }
    if (asked || document.hidden) return window.location.reload()
    // Updated from another tab: switch once this one is out of sight, so no typing is lost.
    document.addEventListener('visibilitychange', () => document.hidden && window.location.reload(), { once: true })
  })
  try {
    const reg = (registration = await sw.register('sw.js', { updateViaCache: 'none' }))
    const watch = (w: ServiceWorker | null) => {
      const check = () => {
        if (w?.state === 'installed' && reg.active && reg.active !== w) set({ update: true })
        if (w?.state === 'activated') set({ saved: true })
      }
      check()
      w?.addEventListener('statechange', check)
    }
    watch(reg.active)
    watch(reg.waiting)
    watch(reg.installing)
    reg.addEventListener('updatefound', () => watch(reg.installing))
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) reg.update().catch(() => {})
    })
  } catch {
    // Still usable with a signal; tried again next time the app opens.
  }
}
