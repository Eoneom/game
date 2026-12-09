import React from 'react'

import { PlayerLink } from '#player/link'
import { FactionTranslations } from '#faction/translations'
import { passageLine } from '#territory/format'
import { PassageShowOnMapButton } from '#territory/show-on-map'
import type { ReportBuilder } from '#communication/report/layout'

/**
 * `territory_passage` report (slice 065 §5, 075 §3.4): the mover, then one line per passage with its time, its action
 * and « Voir sur la carte » in the details. Nothing else: no origin, destination, troops or crossed cells.
 */
export const territoryPassageView: ReportBuilder = report => {
  const passage = report.territory_passage
  if (!passage) return null
  const count = passage.passages.length
  const last = passage.passages.reduce<typeof passage.passages[number] | null>(
    (latest, entry) => (!latest || entry.entry_at > latest.entry_at ? entry : latest),
    null
  )
  return {
    headline: (
      <>
        <PlayerLink id={passage.mover.id} name={passage.mover.name} alliance_tag={passage.mover.alliance_tag} /> a traversé votre territoire
        {count > 1 ? ` (${count} passages)` : ''}
      </>
    ),
    tone: 'alert',
    facts: [
      { label: 'Faction', value: FactionTranslations[passage.mover.faction_code].name },
      ...(last ? [ { label: 'Dernier passage', value: passageLine(last) } ] : []),
    ],
    details: (
      <ul className="m-0 list-none space-y-2 p-0">
        {passage.passages.map(entry => (
          <li key={entry.movement_id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono tabular-nums text-ink">{passageLine(entry)}</span>
            <PassageShowOnMapButton movement_id={entry.movement_id} />
          </li>
        ))}
      </ul>
    ),
  }
}
