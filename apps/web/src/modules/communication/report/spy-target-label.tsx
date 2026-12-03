import React from 'react'
import { ReportSpyTarget } from '@eoneom/api-client'

import { spyTargetPlace } from '#communication/report/spy-translations'
import { factionColor } from '#faction/color'
import { FactionTranslations } from '#faction/translations'
import { CoordinatesLink } from '#ui/coordinates-link'

/**
 * « Ville Bastion (4, 4) — Cible, Liturgie des cendres », coordinates as a link (slice 067); a vanished target is
 * « Case (4, 4) ». The owner has no id in the report: name in its faction colour, not linked.
 */
export const SpyTargetLabel: React.FC<{ target: ReportSpyTarget }> = ({ target }) => {
  const place = spyTargetPlace(target)
  const link = <CoordinatesLink coordinates={target.coordinates} />
  if (!place) return <>Case {link}</>
  if (!target.owner_name) return <>{place} {link}</>
  return (
    <>
      {place} {link} —{' '}
      <span style={target.faction_code ? { color: factionColor(target.faction_code) } : undefined}>{target.owner_name}</span>
      {target.faction_code ? `, ${FactionTranslations[target.faction_code].name}` : ''}
    </>
  )
}
