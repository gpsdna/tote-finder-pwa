import { useEffect, useLayoutEffect, useState } from 'react'

export type Route =
  | { page: 'home' }
  | { page: 'new' }
  | { page: 'backup' }
  | { page: 'scan' }
  | { page: 'labels'; only?: string }
  | { page: 'tote' | 'editTote' | 'item'; id: string }

function parse(): Route {
  const [page, id, sub] = location.hash.replace(/^#\/?/, '').split('/')
  if (page === 'new' || page === 'backup' || page === 'scan') return { page }
  if (page === 'labels') return { page, only: id }
  if (page === 'tote' && id) return { page: sub === 'edit' ? 'editTote' : 'tote', id }
  if (page === 'item' && id) return { page: 'item', id }
  return { page: 'home' }
}

// history.state.depth tells us whether "back" stays inside the app.
const depth = () => (history.state?.depth as number | undefined) ?? 0
const scrolls = new Map<number, number>()
let changed = () => {}

export function go(path: string, replace = false) {
  scrolls.set(depth(), scrollY)
  if (replace) {
    history.replaceState({ depth: depth() }, '', '#/' + path)
    scrolls.delete(depth())
  }
  else {
    history.pushState({ depth: depth() + 1 }, '', '#/' + path)
    scrolls.delete(depth())
  }
  changed()
}

export function back(fallback = '') {
  if (depth() > 0) history.back()
  else go(fallback, true)
}

export function useRoute(): Route {
  const [route, setRoute] = useState(parse)
  useEffect(() => {
    history.scrollRestoration = 'manual'
    changed = () => setRoute(parse())
    addEventListener('popstate', changed)
    return () => removeEventListener('popstate', changed)
  }, [])
  useLayoutEffect(() => {
    scrollTo(0, scrolls.get(depth()) ?? 0)
  }, [route])
  useEffect(() => {
    let frame = 0
    const remember = () => {
      cancelAnimationFrame(frame)
      const d = depth()
      frame = requestAnimationFrame(() => d === depth() && scrolls.set(d, scrollY))
    }
    addEventListener('scroll', remember, { passive: true })
    return () => removeEventListener('scroll', remember)
  }, [])
  return route
}
