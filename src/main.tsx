import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './app/App'
import { boot } from './app/connection'
import './styles/main.css'

// Bluetooth and serial only exist on secure pages.
if (!isSecureContext && location.protocol === 'http:') location.replace(location.href.replace(/^http:/, 'https:'))

boot()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter><App /></BrowserRouter>
  </StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => {
  void navigator.serviceWorker.register('/sw.js')
  const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData
  if (!saving) void navigator.serviceWorker.ready.then((r) => r.active?.postMessage('fill'))
})
