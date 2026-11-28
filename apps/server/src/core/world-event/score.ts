import type { BattleStateJson } from '#core/combat/type/battle-stack'
import {
  defenderAttackByOwner,
  lostValue,
  splitDefenderCredit,
} from '#core/ranking/military'
import {
  HORDE_FIRST_REWARD,
  HORDE_POINTS_PER_HELD_WAVE,
  HORDE_TIER3_WATER,
  HORDE_TIER_REWARD_HOURS,
  HORDE_TIER_THRESHOLDS,
  HORDE_TOP_COUNT,
  HORDE_TOP_REWARD,
  HORDE_VALUE_PER_POINT,
} from '#core/world-event/constant/rules'
import type { Resource } from '#shared/resource'

export type HordeTier = 0 | 1 | 2 | 3

/** Server ratio: horde value destroyed / sent, 0 when nothing was sent. */
export const destroyedRatio = (destroyed: number, sent: number): number => sent <= 0 ? 0 : Math.min(1, destroyed / sent)

/** 0 below 40 %, 1 (Bronze) ≥ 40 %, 2 (Argent) ≥ 60 %, 3 (Or) ≥ 80 %. */
export const hordeTier = (ratio: number): HordeTier => {
  let tier: HordeTier = 0
  HORDE_TIER_THRESHOLDS.forEach((threshold, index) => {
    if (ratio >= threshold) {
      tier = (index + 1) as HordeTier
    }
  })
  return tier
}

/** Personal score: `floor(horde value destroyed / 100)` + 25 per held wave. */
export const personalScore = ({
  horde_value_destroyed,
  waves_held,
}: {
  horde_value_destroyed: number
  waves_held: number
}): number => Math.floor(horde_value_destroyed / HORDE_VALUE_PER_POINT) + HORDE_POINTS_PER_HELD_WAVE * waves_held

/** Horde value destroyed in one battle, split between the host and reinforcement owners (034 shares). */
export const hordeValueShares = ({
  state_json,
  host_player_id,
}: {
  state_json: BattleStateJson
  host_player_id: string
}): { player_id: string, value: number }[] => splitDefenderCredit({
  value: lostValue(state_json.cumulative_attacker_losses),
  host_player_id,
  attack_by_owner: defenderAttackByOwner({
    state_json,
    host_player_id,
  }),
}).filter(share => share.value > 0)

type HordeReward = { label: string, hours: number, water: number }

/** Rewards of one participant: the server tier for everyone, the top-10 bonus by rank (1-based). */
export const hordeRewards = ({
  tier,
  rank,
}: {
  tier: HordeTier
  rank: number | null
}): HordeReward[] => {
  const rewards: HordeReward[] = []
  if (tier > 0) {
    rewards.push({
      label: `Palier ${tierLabel(tier)}`,
      hours: HORDE_TIER_REWARD_HOURS[tier],
      water: tier === 3 ? HORDE_TIER3_WATER : 0,
    })
  }
  if (rank !== null && rank <= HORDE_TOP_COUNT) {
    const bonus = rank === 1 ? HORDE_FIRST_REWARD : HORDE_TOP_REWARD
    rewards.push({
      label: rank === 1 ? 'Premier défenseur' : `Top ${HORDE_TOP_COUNT}`,
      hours: bonus.hours,
      water: bonus.water,
    })
  }
  return rewards
}

/** Resources of a reward: `hours` of hourly production plus water. */
export const rewardResources = (reward: HordeReward, hourly: Resource): Partial<Resource> => ({
  plastic: Math.round(hourly.plastic * reward.hours),
  mushroom: Math.round(hourly.mushroom * reward.hours),
  plasma: Math.round(hourly.plasma * reward.hours),
  water: Math.round(hourly.water * reward.hours) + reward.water,
})

export const tierLabel = (tier: HordeTier): string => [
  'aucun',
  'Bronze',
  'Argent',
  'Or',
][tier]
