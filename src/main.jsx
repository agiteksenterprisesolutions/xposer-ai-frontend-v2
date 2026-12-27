import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { installSafeConsole } from './lib/safeConsole'
import { i18nReady } from './i18n'
// Arabic interface font, served from our own origin: no page loads anything
// from a third party (reporter privacy; "Before you report", XPAI-114).
// unicode-range subsets mean a browser only downloads it for Arabic text.
import '@fontsource/ibm-plex-sans-arabic/400.css'
import '@fontsource/ibm-plex-sans-arabic/500.css'
import '@fontsource/ibm-plex-sans-arabic/600.css'
import '@fontsource/ibm-plex-sans-arabic/700.css'
import './index.css'
import App from './App.jsx'
import { registerServiceWorker } from './lib/serviceWorker'

// Before anything can log: no case content in the console (XPAI-204).
installSafeConsole()

// First render once the interface text is in, so nothing shows raw keys or
// flips direction. If a language file fails to load, i18next falls back to
// English (or the keys) and the app still starts.
const render = () => createRoot(document.getElementById('root')).render(<App />)
i18nReady.then(render, render)
registerServiceWorker()