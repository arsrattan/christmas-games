import React from 'react'
import { MechanicPopup } from '../../../shared/Explain.jsx'
import { Gem, WildPair, GEMS } from './Gem.jsx'

/** Pop-up card the first time a face-off, cascade or wild happens. */
export function Intro({ g, mode = 'tv' }) {
  const id = g.intro?.id
  const f = g.faceoff
  let icon = null, accent
  if (id === 'wild' && g.wild) icon = <WildPair symbols={g.wild.symbols} size="1.6em" />
  else if ((id === 'faceoff' || id === 'cascade') && f?.a.symbol) { icon = <Gem symbol={f.a.symbol} size="1.6em" />; accent = GEMS[f.a.symbol]?.color }
  return <MechanicPopup game="faceoff" mode={mode} intro={g.intro} icon={icon} accent={accent} />
}
