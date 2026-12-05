import React from 'react'
import Host from './Host.jsx'
import GM from './GM.jsx'
import Player from './Player.jsx'

export default function App() {
  const path = window.location.pathname
  if (path.startsWith('/host')) return <Host />
  if (path.startsWith('/gm')) return <GM />
  return <Player />
}
