import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { enableChipDrag } from './lib/chipDrag'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App'
import { AuthProvider } from './auth'
import { refreshTabIcon } from './lib/branding'
import { startSync } from './lib/offline'

refreshTabIcon()
window.addEventListener('pageshow', refreshTabIcon)

enableChipDrag()
startSync()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <AuthProvider><App /></AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)

// Offline support and installability. Skipped in dev so hot reload stays predictable.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => {})
  })
}
