import React from 'react'
import type { InterceptionOutcome } from '@eoneom/api-client'

import { CoordinatesLink } from '#ui/coordinates-link'
import type { ReportBuilder } from '#communication/report/layout'

/** Why the interception failed (slice 068 §6.5): the long sentence of the details. */
export const InterceptionOutcomeLabels: Record<InterceptionOutcome, string> = {
  target_lost: 'Cible perdue : le mouvement visé s\'est arrêté, a changé d\'ordre ou a disparu.',
  too_late: 'Trop tard : la cible est passée avant l\'arrivée de vos troupes.',
  cell_taken: 'Case occupée : une autre armée ou un établissement tenait la case de rencontre.',
  never_came: 'Cible jamais venue : vos troupes ont attendu en vain.',
}

/** The short reason of the Headline (slice 075 §3.3). */
const INTERCEPTION_REASONS: Record<InterceptionOutcome, string> = {
  target_lost: 'cible perdue',
  too_late: 'trop tard',
  cell_taken: 'case occupée',
  never_came: 'la cible n\'est jamais venue',
}

/** `interception` (slice 068 §10, written only on a miss): the interceptor's owner; the troops stand on the cell. */
export const interceptionView: ReportBuilder = report => {
  const interception = report.interception
  if (!interception) return null
  return {
    headline: <>Interception manquée en <CoordinatesLink coordinates={{ x: interception.x, y: interception.y }} /> : {INTERCEPTION_REASONS[interception.outcome]}</>,
    tone: 'failure',
    facts: [
      ...(interception.target_owner_name ? [ { label: 'Cible', value: `troupes de ${interception.target_owner_name}` } ] : []),
      {
        label: 'Vos troupes',
        value: interception.outcome === 'cell_taken' ? 'rentrent' : 'tiennent la case de rencontre, en halte',
      },
    ],
    details: <p>{InterceptionOutcomeLabels[interception.outcome]}</p>,
  }
}
