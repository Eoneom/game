import React from 'react'
import type { InterceptionOutcome, ReportInterceptionMetadata } from '@eoneom/api-client'

import { LayoutDetailsContent } from '#ui/layout/details/content'
import { CoordinatesLink } from '#ui/coordinates-link'

export const INTERCEPTION_REPORT_TITLE = 'Interception manquée'

/** Why the interception failed (slice 068 §6.5). */
export const InterceptionOutcomeLabels: Record<InterceptionOutcome, string> = {
  target_lost: 'Cible perdue : le mouvement visé s\'est arrêté, a changé d\'ordre ou a disparu.',
  too_late: 'Trop tard : la cible est passée avant l\'arrivée de vos troupes.',
  cell_taken: 'Case occupée : une autre armée ou un établissement tenait la case de rencontre.',
  never_came: 'Cible jamais venue : vos troupes ont attendu en vain.',
}

/** `interception` report (slice 068 §10): the interceptor's owner only; the troops stand on the meeting cell. */
export const InterceptionReportDetails: React.FC<{
  interception: ReportInterceptionMetadata & { target_owner_name: string | null }
}> = ({ interception }) => (
  <LayoutDetailsContent>
    <h1>{INTERCEPTION_REPORT_TITLE}</h1>
    <p className="details-meta">{InterceptionOutcomeLabels[interception.outcome]}</p>
    <p className="details-meta">
      Case de rencontre : <CoordinatesLink coordinates={{ x: interception.x, y: interception.y }} />
    </p>
    {interception.target_owner_name && <p className="details-meta">Cible : troupes de {interception.target_owner_name}</p>}
    <p className="details-meta">
      {interception.outcome === 'cell_taken' ? 'Vos troupes rentrent.' : 'Vos troupes tiennent la case de rencontre, en halte.'}
    </p>
  </LayoutDetailsContent>
)
