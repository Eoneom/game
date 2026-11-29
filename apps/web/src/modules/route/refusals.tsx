import React from 'react'

import { useSetRouteRefusals } from '#route/hooks'

interface Props {
  members: { player_id: string; name: string }[]
  viewerId: string | null
  refused: string[]
  titleClass: string
}

/**
 * « Routes reçues » (slice 061 §4): an ally's resource routes unload in your cities unless you refuse that player
 * (off by default). A refused route pauses.
 */
export const RouteRefusals: React.FC<Props> = ({ members, viewerId, refused, titleClass }) => {
  const save = useSetRouteRefusals()
  const others = members.filter(member => member.player_id !== viewerId)
  if (others.length === 0) return null

  const toggle = (player_id: string, refuse: boolean) => {
    const next = refuse ? [ ...new Set([ ...refused, player_id ]) ] : refused.filter(id => id !== player_id)
    save.mutate(next)
  }

  return (
    <section className="space-y-2">
      <h3 className={titleClass}>Routes reçues</h3>
      <p className="m-0 text-meta text-label">Les routes de vos alliés livrent dans vos villes. Refuser un joueur met ses routes en pause.</p>
      <ul className="m-0 list-none space-y-1 p-0">
        {others.map(member => (
          <li key={member.player_id}>
            <label className="inline-flex items-center gap-2 text-meta text-ink">
              <input
                type="checkbox"
                checked={refused.includes(member.player_id)}
                disabled={save.isPending}
                onChange={event => toggle(member.player_id, event.target.checked)}
              />
              Refuser les routes de {member.name}
            </label>
          </li>
        ))}
      </ul>
    </section>
  )
}
