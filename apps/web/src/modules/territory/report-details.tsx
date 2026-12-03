import React from 'react'
import type { ReportTerritoryPassageMetadata } from '@eoneom/api-client'

import { LayoutDetailsContent } from '#ui/layout/details/content'
import { PlayerLink } from '#player/link'
import { FactionTranslations } from '#faction/translations'
import { PASSAGE_REPORT_TITLE, passageLine } from '#territory/format'
import { PassageShowOnMapButton } from '#territory/show-on-map'

/**
 * `territory_passage` report (slice 065 §5): the mover, then one line per passage with its time, its action and
 * « Voir sur la carte ». Nothing else: no origin, destination, troops or crossed cells.
 */
export const TerritoryPassageReportDetails: React.FC<{ passage: ReportTerritoryPassageMetadata }> = ({ passage }) => (
  <LayoutDetailsContent>
    <h1>{PASSAGE_REPORT_TITLE}</h1>
    <p className="details-meta">
      <PlayerLink id={passage.mover.id} name={passage.mover.name} alliance_tag={passage.mover.alliance_tag} />
      {' · '}{FactionTranslations[passage.mover.faction_code].name}
    </p>
    <ul className="m-0 list-none space-y-2 p-0">
      {passage.passages.map(entry => (
        <li key={entry.movement_id} className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono tabular-nums text-ink">{passageLine(entry)}</span>
          <PassageShowOnMapButton movement_id={entry.movement_id} />
        </li>
      ))}
    </ul>
  </LayoutDetailsContent>
)
