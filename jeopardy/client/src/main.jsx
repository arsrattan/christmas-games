import React from 'react'
import { createRoot } from 'react-dom/client'
// Fonts are bundled (Fontsource) — no CDN, works on any wifi.
import '@fontsource/anton/400.css'
import '@fontsource/manrope/400.css'
import '@fontsource/manrope/700.css'
import '@fontsource/manrope/800.css'
import '@fontsource/space-mono/400.css'
import '@fontsource/space-mono/700.css'
import './theme.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(<App />)
