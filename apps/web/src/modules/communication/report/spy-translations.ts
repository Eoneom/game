import { OutpostType, ReportSpyMetadata, ReportSpyTarget } from '@eoneom/api-client'

const SpyTargetKindLabels: Record<NonNullable<ReportSpyTarget['kind']>, string> = {
  city: 'Ville',
  outpost: 'Avant-poste',
  field: 'Troupes en campagne',
}

export const OutpostTypeLabels: Record<OutpostType, string> = {
  [OutpostType.TEMPORARY]: 'Temporaire',
  [OutpostType.PERMANENT]: 'Permanent',
}

/** « Ville Bastion », « Avant-poste »; `null` for a vanished target (only its cell is left). */
export const spyTargetPlace = (target: ReportSpyTarget): string | null => {
  if (!target.kind) return null
  return target.name ? `${SpyTargetKindLabels[target.kind]} ${target.name}` : SpyTargetKindLabels[target.kind]
}

/** « Tirage 42 % · chance 65 % » (slice 075, percentages like relic theft); null when no roll was made. */
export const formatSpyRoll = (spy: Pick<ReportSpyMetadata, 'roll' | 'p_success'>): string | null => {
  if (spy.roll === null || spy.p_success === null) return null
  return `Tirage ${Math.round(spy.roll * 100)} % · chance ${Math.round(spy.p_success * 100)} %`
}
