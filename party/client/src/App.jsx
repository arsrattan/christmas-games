import React from 'react'
import HubHost from './HubHost.jsx'
import HubGM from './HubGM.jsx'
import HubPhone from './HubPhone.jsx'

export default function App() {
  const path = window.location.pathname
  if (path.startsWith('/host')) return <HubHost />
  if (path.startsWith('/gm')) return <HubGM />
  return <HubPhone />
}
