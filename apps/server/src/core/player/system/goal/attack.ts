import type { BattleStack } from '#core/combat/type/battle-stack'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import type { CombatStrategy } from '#core/combat/value/combat-strategy'
import { FactionService } from '#core/faction/service'
import {
  simulatedDefenderModifiers,
  winningStrategy,
} from '#core/player/system/goal/battle'
import {
  SYSTEM_FAIR_TARGET_MIN_AGE_DAYS,
  SYSTEM_FAIR_TARGET_SCORE_RATIO,
  SYSTEM_SPY_REPORT_MAX_AGE_HOURS,
} from '#core/player/system/constants'
import type {
  AiKnownSettlement,
  AiMoveTroops,
} from '#core/player/system/goal/type'
import { gameHoursMs } from '#core/player/system/goal/roster'
import { TroopService } from '#core/troop/service'
import type { TroopCode } from '#core/troop/constant/code'
import { RankingService } from '#core/ranking/service'
import type { Resource } from '#shared/resource'

/** Loot assumed when no spy report shows the target's stock (a city, an outpost). */
const DEFAULT_CITY_LOOT = 4000
const DEFAULT_OUTPOST_LOOT = 1500

/**
 * Fair targets (slice 058 §6): owner score at least 50 % of the AI's and owner older than 3 game days; attackers of
 * the last 7 days (strike back) are always fair.
 */
export function isFairTarget({
  target,
  own_score,
  now,
  strike_back,
}: {
  target: Pick<AiKnownSettlement, 'owner_score' | 'owner_created_at'>
  own_score: number
  now: number
  strike_back: boolean
}): boolean {
  if (strike_back) {
    return true
  }
  if (target.owner_score < own_score * SYSTEM_FAIR_TARGET_SCORE_RATIO) {
    return false
  }
  if (target.owner_created_at !== null && now - target.owner_created_at < gameHoursMs(24 * SYSTEM_FAIR_TARGET_MIN_AGE_DAYS)) {
    return false
  }
  return true
}

/** A spy report younger than 6 game hours is required before attacking (§6). */
export function needsSpyReport(target: Pick<AiKnownSettlement, 'intel'>, now: number): boolean {
  return !target.intel || now - target.intel.recorded_at > gameHoursMs(SYSTEM_SPY_REPORT_MAX_AGE_HOURS)
}

/** Expected loot: the spied stock minus what the shelter hides, or a modest default. */
function expectedLoot(target: Pick<AiKnownSettlement, 'intel' | 'kind'>): Resource {
  const resources = target.intel?.resources
  if (!resources) {
    const amount = target.kind === 'city' ? DEFAULT_CITY_LOOT : DEFAULT_OUTPOST_LOOT
    return {
      plastic: amount,
      mushroom: amount,
      plasma: 0,
      water: 0,
    }
  }
  const hidden = target.intel?.shelter_hidden
  const left = (key: keyof Resource) => Math.max(0, resources[key] - (hidden?.[key] ?? 0))
  return {
    plastic: left('plastic'),
    mushroom: left('mushroom'),
    plasma: left('plasma'),
    // Water is a currency: it is never looted.
    water: 0,
  }
}

/** Carriers needed to bring `loot` home, capped by those available. */
export function carriersForLoot({
  loot,
  carrier,
  available,
}: {
  loot: Resource
  carrier: TroopCode | null
  available: number
}): number {
  if (!carrier || available <= 0) {
    return 0
  }
  const capacity = TroopService.getTransportCapacity(carrier)
  if (capacity <= 0) {
    return 0
  }
  return Math.min(available, Math.ceil(TroopService.getTransportLoad({ resources: loot }) / capacity))
}

export type RaidCandidate = {
  target: AiKnownSettlement
  strategy: CombatStrategy
  score: number
  loot: Resource
}

/**
 * The defender's stacks the AI knows: the spy report's troops and defenses (none known = an empty cell), and the
 * militia (slice 070): the one the spy saw, or the full one for an older report.
 */
function knownDefenderStacks(target: AiKnownSettlement): BattleStack[] {
  const troops = target.intel?.troops ?? []
  const defenses = target.kind === 'city' ? target.intel?.defenses ?? [] : []
  const militia = target.intel?.militia ?? target.full_militia ?? 0
  return [
    ...(militia > 0
      ? [ {
        kind: 'militia' as const,
        count: militia,
      } ]
      : []),
    ...troops.filter(troop => troop.count > 0),
    ...defenses.filter(defense => defense.count > 0).map(defense => ({
      kind: 'defense' as const,
      code: defense.code,
      count: defense.count,
    })),
  ]
}

/**
 * Raid score (§6): expected loot value when the simulation (with the spy report) says the army wins, plus the
 * human bonus (025), the strike back bonus and minus the distance; `null` when the army would lose.
 */
export function scoreRaid({
  target,
  army,
  human_target_score_bonus,
  strike_back,
}: {
  target: AiKnownSettlement
  army: AiMoveTroops
  human_target_score_bonus: number
  strike_back: boolean
}): RaidCandidate | null {
  const kind = target.kind === 'city' ? BattleTargetKind.CITY : BattleTargetKind.OUTPOST
  const strategy = winningStrategy({
    attackers: army,
    defender_stacks: knownDefenderStacks(target),
    defender_modifiers: simulatedDefenderModifiers({
      target_kind: kind,
      defender_faction_code: target.faction_code,
    }),
  })
  if (!strategy) {
    return null
  }
  const loot = expectedLoot(target)
  const human_bonus = FactionService.isPlayable(target.faction_code) ? human_target_score_bonus : 0
  const score = RankingService.resourceValue(loot) / 100
    + human_bonus
    + (strike_back ? 1000 : 0)
    + (target.kind === 'city' ? 50 : 0)
    - target.distance * 5
  return {
    target,
    strategy,
    score,
    loot,
  }
}
