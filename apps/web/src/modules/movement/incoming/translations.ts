import type { TroopIncomingMovement } from '@eoneom/api-client'

const IncomingTargetKindLabels: Record<TroopIncomingMovement['target']['kind'], string> = {
  city: 'Ville',
  outpost: 'Avant-poste',
  field: 'Troupes en campagne',
}

/** « Ville Bastion », « Avant-poste », « Troupes en campagne » (the coordinates follow as a link, slice 067). */
export const incomingTargetName = (target: TroopIncomingMovement['target']): string => target.name
  ? `${IncomingTargetKindLabels[target.kind]} ${target.name}`
  : IncomingTargetKindLabels[target.kind]

/** Army size as revealed at detection 3 (rounded to the nearest 10). */
export const formatIncomingUnitCount = (unit_count: number): string =>
  `≈ ${unit_count} unité${unit_count > 1 ? 's' : ''}`
