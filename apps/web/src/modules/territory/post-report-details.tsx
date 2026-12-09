import React from 'react'

import { Button } from '#ui/button'
import { CoordinatesLink, useShowOnMap } from '#ui/coordinates-link'
import { GameTime } from '#ui/game-time'
import { PlayerLink } from '#player/link'
import { FactionTranslations } from '#faction/translations'
import { SHOW_ON_MAP, postLine } from '#territory/format'
import type { ReportBuilder } from '#communication/report/layout'

const ShowPostButton: React.FC<{ x: number, y: number }> = ({ x, y }) => {
  const showOnMap = useShowOnMap()
  return (
    <Button variant="ghost" className="px-2 py-1" onClick={() => showOnMap({ x, y }, { centreOnly: true })}>
      {SHOW_ON_MAP}
    </Button>
  )
}

/**
 * `territory_post` report (slice 068 §10, 075 §3.4): the post owner, then one line per post with its time, its cell and
 * « Voir sur la carte » in the details. Every cell lies on the reader's own land.
 */
export const territoryPostView: ReportBuilder = report => {
  const post = report.territory_post
  if (!post) return null
  const count = post.posts.length
  const last = post.posts.reduce<typeof post.posts[number] | null>((latest, entry) => (!latest || entry.at > latest.at ? entry : latest), null)
  return {
    headline: (
      <>
        Des troupes de <PlayerLink id={post.post_owner.id} name={post.post_owner.name} alliance_tag={post.post_owner.alliance_tag} /> stationnent
        sur votre territoire{count > 1 ? ` (${count} postes)` : ''}
      </>
    ),
    tone: 'alert',
    facts: [
      { label: 'Faction', value: FactionTranslations[post.post_owner.faction_code].name },
      ...(last ? [ { label: 'Dernier poste', value: <><GameTime at={last.at} /> · <CoordinatesLink coordinates={{ x: last.x, y: last.y }} /></> } ] : []),
    ],
    details: (
      <ul className="m-0 list-none space-y-2 p-0">
        {post.posts.map(entry => (
          <li key={`${entry.post_id}-${entry.at}`} className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono tabular-nums text-ink">{postLine(entry)}</span>
            <ShowPostButton x={entry.x} y={entry.y} />
          </li>
        ))}
      </ul>
    ),
  }
}
