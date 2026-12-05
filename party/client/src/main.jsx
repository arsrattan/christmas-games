import React from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/anton/400.css'
import '@fontsource/manrope/400.css'
import '@fontsource/manrope/700.css'
import '@fontsource/manrope/800.css'
import '@fontsource/space-mono/400.css'
import '@fontsource/space-mono/700.css'
// Each game's theme is swapped in while that game is on screen (see useGameTheme); the hub's own
// rules sit on top of whichever is loaded.
import { setGameTheme } from './bits.jsx'
import './party.css'
import App from './App.jsx'

setGameTheme(null)
createRoot(document.getElementById('root')).render(<App />)
