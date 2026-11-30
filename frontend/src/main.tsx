import '@fontsource-variable/inter'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/nunito'
import '@fontsource-variable/nunito/wght-italic.css'
import '@fontsource-variable/fraunces/opsz.css'
import '@fontsource-variable/fraunces/opsz-italic.css'
import '@fontsource-variable/caveat'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './styles/global.css'
import { initContrast } from './lib/contrast'
import { initTheme } from './lib/theme'
import { isOfflineApp } from './lib/api/offline'
import { installExternalLinkInterceptor } from './lib/links'
import App from './App'
import { loadLocale } from './i18n/catalog'
import { getLocale, setLocale } from './i18n/locale'

// Before the first render, so theme and high contrast are on from the first paint.
initTheme()
initContrast()
if (isOfflineApp()) {
  setLocale('en')
  installExternalLinkInterceptor()
  // Suppress default browser right-click menu on app chrome so desktop feels native (keep inputs & canvas intact).
  window.addEventListener('contextmenu', (e) => {
    const target = e.target as HTMLElement | null
    if (!target) return
    if (target.closest('input, textarea, [contenteditable="true"], canvas')) return
    e.preventDefault()
  })
} else {
  await loadLocale(getLocale()).catch(() => setLocale('en'))
}

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
