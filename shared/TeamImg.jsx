import React, { useState } from 'react'

/** A team's icon from the party config. If the image won't load (a bad URL), the team's color dot. */
export function TeamImg({ team, className = 'team-icon', style, fallback }) {
  const [failed, setFailed] = useState(null)
  if (!team?.icon) return fallback ?? null
  if (failed === team.icon) return fallback ?? <span className="team-dot" style={{ background: team.color, ...style }} />
  return <img className={className} src={team.icon} alt="" style={style} onError={() => setFailed(team.icon)} />
}
