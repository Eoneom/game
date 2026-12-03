import type {
  AchievementCode,
  AchievementTier,
  PlayerProfileBattleRecord,
  PlayerProfileBiggestBattle,
} from '@eoneom/api-client'

import { achievementName as objectiveAchievementName } from '#objective/translations'
import { formatInteger } from '#helpers/number'

export const PROFILE_COPY = {
  ownNote: 'Voici ce que les autres joueurs voient.',
  systemBadge: 'Contrôlé par le système',
  noAlliance: 'Sans alliance',
  ranksPending: 'Classement en cours de calcul',
  unranked: 'Non classé',
  noAchievement: 'Aucun succès pour l\'instant.',
  noBattle: 'Aucune bataille',
  write: 'Écrire',
  block: 'Bloquer',
  unblock: 'Débloquer',
} as const

export const BattleRoleLabels: Record<PlayerProfileBiggestBattle['role'], string> = {
  attacker: 'Attaque',
  defender: 'Défense',
  reinforcement: 'Renfort',
}

const BattleOutcomeLabels: Record<PlayerProfileBiggestBattle['outcome'], string> = {
  victory: 'Victoire',
  defeat: 'Défaite',
  draw: 'Nul',
}

export const BattleTargetLabels: Record<PlayerProfileBiggestBattle['target_kind'], string> = {
  city: 'Ville',
  outpost: 'Avant-poste',
  field: 'Troupes en campagne',
  movement: 'Troupes en marche',
}

export const AchievementTierLabels: Record<AchievementTier, string> = {
  bronze: 'Bronze',
  silver: 'Argent',
  gold: 'Or',
}

const TIER_ORDER: AchievementTier[] = [ 'bronze', 'silver', 'gold' ]

export const tierRank = (tier: AchievementTier): number => TIER_ORDER.indexOf(tier)

/** Name of an achievement or title, from slice 052's catalogue. */
export const achievementName = (code: AchievementCode): string => objectiveAchievementName(code)

const plural = (count: number, singular: string, pluralForm = `${singular}s`): string =>
  `${formatCount(count)} ${count > 1 ? pluralForm : singular}`

export const formatCount = (value: number): string => formatInteger(value)

export const cityCountLabel = (count: number): string => plural(count, 'ville')

/** « Territoire : 37 cases » (slice 065). */
export const territoryCellsLabel = (count: number): string => `Territoire : ${plural(count, 'case')}`

/** « Carte : 4,2 % du continent » from a share per mille (slice 064). */
export const mapShareLabel = (per_mille: number): string =>
  `Carte : ${(per_mille / 10).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} % du continent`

/** « 1ᵉʳ / 340 », « 12ᵉ / 340 ». */
export const formatRankPosition = (rank: number, rankedCount: number): string =>
  `${rank}${rank === 1 ? 'ᵉʳ' : 'ᵉ'} / ${formatCount(rankedCount)}`

/** « 18 gagnées · 4 perdues · 1 nul ». */
export const attacksLine = (record: PlayerProfileBattleRecord): string => [
  plural(record.attacks_won, 'gagnée'),
  plural(record.attacks_lost, 'perdue'),
  plural(record.attacks_drawn, 'nul'),
].join(' · ')

/** « 11 tenues · 2 perdues ». */
export const defensesLine = (record: PlayerProfileBattleRecord): string => [
  plural(record.defenses_held, 'tenue'),
  plural(record.defenses_lost, 'perdue'),
].join(' · ')

/** No battle at all: every shown counter at 0 and no biggest battle. */
export const hasNoBattle = (record: PlayerProfileBattleRecord): boolean =>
  record.attacks_won + record.attacks_lost + record.attacks_drawn + record.defenses_held + record.defenses_lost === 0
  && record.biggest_battle === null

/** « Victoire · 812 unités détruites ». */
export const biggestBattleOutcomeLine = (battle: PlayerProfileBiggestBattle): string =>
  `${BattleOutcomeLabels[battle.outcome]} · ${plural(battle.units_destroyed, 'unité détruite', 'unités détruites')}`

/** « ≈ 2 140 pts de pertes ». */
export const biggestBattlePointsLine = (battle: PlayerProfileBiggestBattle): string =>
  `≈ ${formatCount(battle.points)} pts de pertes`
