import { FactionCode } from '#core/faction/constant/code'
import { ExchangeResource } from '#core/exchange/value/resource'
import { AiGoalCode } from '#core/player/system/goal/type'

const ALPHA_SYSTEM_PLAYER_NAME = 'Alpha'
const HARROW_SYSTEM_PLAYER_NAME = 'Harrow'

export enum SystemAiProfileId {
  SINGULARITY_DEFAULT = 'singularity_default',
  ASH_LITURGY_AGGRESSIVE = 'ash_liturgy_aggressive',
}

/** Personality of an AI empire (slice 058 §8): goal priorities and traits. */
export type SystemAiProfile = {
  id: SystemAiProfileId
  /** Higher first; `defend` always comes first while a threat lasts. */
  priorities: Record<AiGoalCode, number>
  /** City target relative to the top human (§7): 0 for Alpha, −1 for Harrow. */
  city_target_offset: number
  /** Building level sum target as a share of the top human's (§7). */
  building_pacing_ratio: number
  /** Army power target as a share of the top human's after the first 3 days (§7). */
  army_pacing_ratio: number
  /** Share of each city's defense capacity filled without threats (§5). */
  defense_base_ratio: number
  /** Occupies a city when the army is at least 1.5 × its required power, with carriers (slice 070 §8). */
  may_occupy: boolean
  /** Target bonus on players of a playable faction (025). */
  human_target_score_bonus: number
  /** Sends its army along the « Nuit des cendres » waves (053). */
  joins_ash_night: boolean
  /** Game hours between two raids of the same target. */
  raid_cooldown_hours: number
  /** Research Arsenal technologies ahead of Économie (slice 027). */
  research_arsenal_first: boolean
  /** Water per lot when the book has no trade yet. */
  default_prices: Record<ExchangeResource, number>
  /** Slice 068 §12.1: an interception is sent only with this army power ratio over the attacker. */
  intercept_margin: number
  /** Slice 068 §12.1: attacks of 7 days by one attacker before the AI lays an ambush on its route. */
  ambush_min_attacks: number
  /** Slice 068 §12.1: share of the nearest city's combat power sent to the ambush. */
  ambush_army_share: number
}

const DEFAULT_PRICES: Record<ExchangeResource, number> = {
  [ExchangeResource.PLASTIC]: 10,
  [ExchangeResource.MUSHROOM]: 10,
  [ExchangeResource.PLASMA]: 5,
}

const SINGULARITY_DEFAULT_PROFILE: SystemAiProfile = {
  id: SystemAiProfileId.SINGULARITY_DEFAULT,
  // Rival empire: economy, cities, outposts, army.
  priorities: {
    [AiGoalCode.DEFEND]: 1000,
    [AiGoalCode.PRUNE_OUTPOSTS]: 95,
    [AiGoalCode.UNLOCK_GATHERERS]: 92,
    [AiGoalCode.STAFF_OUTPOSTS]: 90,
    [AiGoalCode.CORE_ECONOMY]: 85,
    [AiGoalCode.GROW_CITY]: 82,
    [AiGoalCode.FOUND_CITY]: 80,
    [AiGoalCode.EXPAND_OUTPOSTS]: 75,
    [AiGoalCode.PLASMA_AND_WATER]: 65,
    [AiGoalCode.STRIKE_BACK]: 62,
    [AiGoalCode.ARMY]: 60,
    [AiGoalCode.FORTIFY]: 55,
    [AiGoalCode.COLLECT_WRECKAGE]: 50,
    [AiGoalCode.RAID]: 40,
    [AiGoalCode.AMBUSH]: 40,
    [AiGoalCode.TRADE]: 35,
  },
  city_target_offset: 0,
  building_pacing_ratio: 0.9,
  army_pacing_ratio: 1,
  defense_base_ratio: 0.5,
  may_occupy: true,
  human_target_score_bonus: 0,
  joins_ash_night: false,
  raid_cooldown_hours: 12,
  research_arsenal_first: false,
  default_prices: DEFAULT_PRICES,
  intercept_margin: 1.3,
  ambush_min_attacks: 2,
  ambush_army_share: 0.25,
}

const ASH_LITURGY_AGGRESSIVE_PROFILE: SystemAiProfile = {
  id: SystemAiProfileId.ASH_LITURGY_AGGRESSIVE,
  // Raider: army, raids, outposts, economy.
  priorities: {
    [AiGoalCode.DEFEND]: 1000,
    [AiGoalCode.PRUNE_OUTPOSTS]: 95,
    [AiGoalCode.STRIKE_BACK]: 90,
    [AiGoalCode.UNLOCK_GATHERERS]: 88,
    [AiGoalCode.ARMY]: 86,
    [AiGoalCode.RAID]: 84,
    [AiGoalCode.STAFF_OUTPOSTS]: 82,
    [AiGoalCode.COLLECT_WRECKAGE]: 78,
    [AiGoalCode.EXPAND_OUTPOSTS]: 76,
    [AiGoalCode.CORE_ECONOMY]: 74,
    [AiGoalCode.GROW_CITY]: 70,
    [AiGoalCode.FOUND_CITY]: 66,
    [AiGoalCode.AMBUSH]: 70,
    [AiGoalCode.FORTIFY]: 50,
    [AiGoalCode.PLASMA_AND_WATER]: 45,
    [AiGoalCode.TRADE]: 40,
  },
  city_target_offset: -1,
  building_pacing_ratio: 0.7,
  army_pacing_ratio: 1.2,
  defense_base_ratio: 0.25,
  may_occupy: false,
  human_target_score_bonus: 500,
  joins_ash_night: true,
  raid_cooldown_hours: 4,
  research_arsenal_first: true,
  default_prices: DEFAULT_PRICES,
  intercept_margin: 1.2,
  ambush_min_attacks: 1,
  ambush_army_share: 0.35,
}

const PROFILES: Record<SystemAiProfileId, SystemAiProfile> = {
  [SystemAiProfileId.SINGULARITY_DEFAULT]: SINGULARITY_DEFAULT_PROFILE,
  [SystemAiProfileId.ASH_LITURGY_AGGRESSIVE]: ASH_LITURGY_AGGRESSIVE_PROFILE,
}

const PROFILE_BY_PLAYER_NAME: Record<string, SystemAiProfileId> = {
  [ALPHA_SYSTEM_PLAYER_NAME]: SystemAiProfileId.SINGULARITY_DEFAULT,
  [HARROW_SYSTEM_PLAYER_NAME]: SystemAiProfileId.ASH_LITURGY_AGGRESSIVE,
}

const PROFILE_BY_FACTION: Partial<Record<FactionCode, SystemAiProfileId>> = {
  [FactionCode.THE_TECHNOLOGICAL_SINGULARITY]: SystemAiProfileId.SINGULARITY_DEFAULT,
  [FactionCode.THE_ASH_LITURGY]: SystemAiProfileId.ASH_LITURGY_AGGRESSIVE,
}

export function getSystemAiProfile(profile_id: SystemAiProfileId): SystemAiProfile {
  return PROFILES[profile_id]
}

export function resolveSystemAiProfile({
  player_name,
  faction_code,
}: {
  player_name: string
  faction_code: FactionCode
}): SystemAiProfile {
  return getSystemAiProfile(PROFILE_BY_PLAYER_NAME[player_name]
    ?? PROFILE_BY_FACTION[faction_code]
    ?? SystemAiProfileId.SINGULARITY_DEFAULT)
}
