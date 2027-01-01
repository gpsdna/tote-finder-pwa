import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/outfit'
import './styles.css'
import { BackupPage } from './BackupPage'
import { Home } from './Home'
import { ItemPage } from './ItemPage'
import { LabelsPage } from './LabelsPage'
import { ScanPage } from './ScanPage'
import { removeOldHelpers } from './identify'
import { startOffline } from './offline'
import { go, useRoute } from './router'
import { StoreProvider, useStore } from './store'
import { ToteForm } from './ToteForm'
import { TotePage } from './TotePage'
import { ToastBar } from './ui'

function App() {
  const route = useRoute()
  const { totes, items } = useStore()
  const [query, setQuery] = useState('')
  const [area, setArea] = useState('')

  const tote = route.page === 'tote' || route.page === 'editTote' ? totes.find((t) => t.id === route.id) : undefined
  const item = route.page === 'item' ? items.find((i) => i.id === route.id) : undefined
  const missing = !tote && !item && 'id' in route

  // The page's tote or item no longer exists (for example, an undone add).
  useEffect(() => {
    if (!missing) return
    const t = setTimeout(() => go('', true), 300)
    return () => clearTimeout(t)
  }, [missing])

  return (
    <>
      {route.page === 'home' && <Home {...{ query, setQuery, area, setArea }} />}
      {route.page === 'new' && <ToteForm key="new" />}
      {route.page === 'tote' && tote && <TotePage key={tote.id} tote={tote} />}
      {route.page === 'editTote' && tote && <ToteForm key={tote.id} tote={tote} />}
      {item && <ItemPage key={item.id} item={item} />}
      {route.page === 'backup' && <BackupPage />}
      {route.page === 'labels' && <LabelsPage key={route.only ?? 'all'} only={route.only} />}
      {route.page === 'scan' && <ScanPage />}
      <ToastBar />
    </>
  )
}

removeOldHelpers()
startOffline()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
)
