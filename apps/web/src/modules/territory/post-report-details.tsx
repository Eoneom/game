import React from 'react'
import type { ReportTerritoryPostMetadata } from '@eoneom/api-client'

import { LayoutDetailsContent } from '#ui/layout/details/content'
import { Button } from '#ui/button'
import { useShowOnMap } from '#ui/coordinates-link'
import { PlayerLink } from '#player/link'
import { FactionTranslations } from '#faction/translations'
import { POST_REPORT_TITLE, SHOW_ON_MAP, postLine } from '#territory/format'

const ShowPostButton: React.FC<{ x: number, y: number }> = ({ x, y }) => {
  const showOnMap = useShowOnMap()
  return (
    <Button variant="ghost" className="px-2 py-1" onClick={() => showOnMap({ x, y }, { centreOnly: true })}>
      {SHOW_ON_MAP}
    </Button>
  )
}

/**
 * `territory_post` report (slice 068 §10): the post owner, then one line per post with its time, its cell and « Voir
 * sur la carte ». Every cell lies on the reader's own land.
 */
export const TerritoryPostReportDetails: React.FC<{ post: ReportTerritoryPostMetadata }> = ({ post }) => (
  <LayoutDetailsContent>
    <h1>{POST_REPORT_TITLE}</h1>
    <p className="details-meta">
      <PlayerLink id={post.post_owner.id} name={post.post_owner.name} alliance_tag={post.post_owner.alliance_tag} />
      {' · '}{FactionTranslations[post.post_owner.faction_code].name}
    </p>
    <ul className="m-0 list-none space-y-2 p-0">
      {post.posts.map(entry => (
        <li key={`${entry.post_id}-${entry.at}`} className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono tabular-nums text-ink">{postLine(entry)}</span>
          <ShowPostButton x={entry.x} y={entry.y} />
        </li>
      ))}
    </ul>
  </LayoutDetailsContent>
)
