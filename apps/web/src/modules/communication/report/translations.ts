import { DefenseCode, ReportBattleMetadata, ReportType, Terrain } from '@eoneom/api-client'
import { TERRAIN_LABELS } from '#map/relief'
import { DefenseTranslations } from '#defense/translations'
import { formatCoordinates } from '#helpers/coordinates'

export const ReportTypeLabels: Record<ReportType, string> = {
  [ReportType.EXPLORATION]: 'Exploration',
  [ReportType.BASE]: 'Base',
  [ReportType.REBASE]: 'Rebase',
  [ReportType.TRANSPORT]: 'Transport',
  [ReportType.BATTLE]: 'Bataille',
  [ReportType.SPY]: 'Espionnage',
  [ReportType.SPY_DETECTED]: 'Espion repéré',
  [ReportType.REINFORCEMENT]: 'Renforts alliés',
  [ReportType.TRADE]: 'Bourse',
  [ReportType.COLLECT]: 'Récupération',
  [ReportType.EXPEDITION]: 'Rapport d\'expédition',
  [ReportType.RELIC]: 'Relique',
  [ReportType.WORLD_EVENT]: 'Événement',
  [ReportType.CARAVAN]: 'Caravane marchande',
  [ReportType.GUILD]: 'Guilde',
  [ReportType.DELIVERY]: 'Livraison alliée',
  [ReportType.TERRAFORM]: 'Terraformation',
  [ReportType.CONTACT]: 'Premier contact',
  [ReportType.TERRITORY_PASSAGE]: 'Passage sur votre territoire',
  [ReportType.TERRITORY_POST]: 'Troupes sur votre territoire',
  [ReportType.INTERCEPTION]: 'Interception',
  [ReportType.OCCUPATION]: 'Occupation',
  [ReportType.OCCUPATION_SABOTAGE]: 'Sabotage',
}

/**
 * Field encounter titles (slice 068 §10): post side « Interception réussie en (x, y) » / « Embuscade en (x, y) »;
 * movement side « Vos troupes ont été interceptées » / « … sont tombées dans une embuscade ». `null` for a 024 attack.
 */
export const battleReportTitle = ({
  context,
  perspective,
  cell,
}: {
  context?: ReportBattleMetadata['context']
  perspective: ReportBattleMetadata['perspective']
  cell: { x: number, y: number }
}): string | null => {
  if (!context || context === 'attack') return null
  // Slice 070: a revolt and a liberation are fought on the occupied place.
  if (context === 'revolt') return perspective === 'attacker' ? 'Révolte' : 'Révolte contre votre garnison'
  if (context === 'liberation') return perspective === 'attacker' ? 'Libération' : 'Libération contre votre garnison'
  const where = formatCoordinates(cell)
  if (perspective === 'attacker') {
    return context === 'interception' ? `Interception réussie en ${where}` : `Embuscade en ${where}`
  }
  return context === 'interception' ? 'Vos troupes ont été interceptées' : 'Vos troupes sont tombées dans une embuscade'
}

const MINUTE_MS = 60_000

/** « Elles poursuivent leur route (retard 5 min) » / « Elles ont été anéanties », read from the movement's side. */
export const encounterLine = (
  perspective: ReportBattleMetadata['perspective'],
  encounter: NonNullable<ReportBattleMetadata['encounter']>
): string => {
  const subject = perspective === 'attacker' ? 'Les troupes rencontrées' : 'Elles'
  return encounter.movement_continued
    ? `${subject} poursuivent leur route (retard ${Math.max(1, Math.round(encounter.delay_ms / MINUTE_MS))} min)`
    : `${subject} ont été anéanties`
}

export type BattleResultKind = 'victory' | 'defeat' | 'draw'

/** A `reinforcement` perspective fought on the defender side (slice 033). */
export const battleResultKind = ({
  perspective,
  winner,
}: {
  perspective: 'attacker' | 'defender' | 'reinforcement'
  winner: 'attacker' | 'defender' | 'draw'
}): BattleResultKind => {
  if (winner === 'draw') return 'draw'
  const side = perspective === 'reinforcement' ? 'defender' : perspective
  return winner === side ? 'victory' : 'defeat'
}

const BattleResultLabels: Record<BattleResultKind, string> = {
  victory: 'Victoire',
  defeat: 'Défaite',
  draw: 'Égalité',
}

export const battleResultLabel = (args: Parameters<typeof battleResultKind>[0]): string =>
  BattleResultLabels[battleResultKind(args)]

type CombatModifiers = {
  attack: number
  life: number
  fortification?: number
  /** Garrison life bonus of the city owner's own troops (slice 037). */
  garrison?: number
}

const formatModifierPercent = (multiplier: number): string => {
  const percent = Math.round((multiplier - 1) * 100)
  return `${percent > 0 ? '+' : ''}${percent} %`
}

type LossLine = ReportBattleMetadata['casualties_defender'][number]

/** City defense loss lines (slice 029): lines without `kind` are troops. */
export const defenseLosses = (lines: LossLine[]): { code: DefenseCode, count: number }[] =>
  lines.flatMap(line => (line.kind === 'defense' ? [ { code: line.code, count: line.count } ] : []))

/** Shield share of the attacker's attack pool, e.g. "-12 %"; null when no shield absorbed anything. */
export const formatShieldReduction = (reduction?: number): string | null =>
  reduction && reduction > 0 ? `-${Math.round(reduction * 100)} %` : null

/** Defender report lines for defenses that grew back (slice 036), e.g. "Mur de mycélium : +3 repoussés". */
export const regrowthLines = (regrown?: { code: DefenseCode, count: number }[]): string[] =>
  (regrown ?? [])
    .filter(line => line.count > 0)
    .map(line => `${DefenseTranslations[line.code].name} : +${line.count} repoussé${line.count > 1 ? 's' : ''}`)

type RoundSummary = ReportBattleMetadata['round_summaries'][number]

/**
 * Battle report lines for the Confederation defenses (slice 039): "Leurres : N pertes absorbées" over the battle and
 * "Canon électromagnétique : tir doublé (siège)" when the railguns fired doubled in at least one round.
 */
export const confederationDefenseLines = (round_summaries: RoundSummary[]): string[] => {
  const absorbed = round_summaries.reduce((sum, row) => sum + (row.decoy_absorbed ?? 0), 0)
  return [
    absorbed > 0 ? `Leurres : ${absorbed} perte${absorbed > 1 ? 's' : ''} absorbée${absorbed > 1 ? 's' : ''}` : null,
    round_summaries.some(row => row.railgun_doubled)
      ? `${DefenseTranslations[DefenseCode.RAILGUN].name} : tir doublé (siège)`
      : null,
  ].filter((line): line is string => line !== null)
}

/** « Terrain : Collines (défense ×1,15) » (slice 055 §7); null on battles started before terrains. */
export const formatBattleTerrain = (terrain?: { id: Terrain; defense_multiplier: number }): string | null =>
  terrain ? `Terrain : ${TERRAIN_LABELS[terrain.id] ?? terrain.id} (défense ×${terrain.defense_multiplier.toFixed(2).replace('.', ',')})` : null

/**
 * Combat modifiers of one side, e.g. "+9 % attaque, +6 % vie" (Arsenal), "+9 % fortification" or
 * "Garnison +15 % vie" (slice 037); null when neutral.
 */
export const formatCombatModifiers = (modifiers?: CombatModifiers): string | null => {
  if (!modifiers) return null
  const parts = [
    modifiers.attack !== 1 ? `${formatModifierPercent(modifiers.attack)} attaque` : null,
    modifiers.life !== 1 ? `${formatModifierPercent(modifiers.life)} vie` : null,
    modifiers.fortification !== undefined && modifiers.fortification !== 1
      ? `${formatModifierPercent(modifiers.fortification)} fortification`
      : null,
    modifiers.garrison !== undefined && modifiers.garrison !== 1
      ? `Garnison ${formatModifierPercent(modifiers.garrison)} vie`
      : null,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(', ') : null
}
