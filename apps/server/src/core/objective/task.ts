import {
  conditionHolds,
  ObjectiveValues
} from '#core/objective/condition'
import { isFeatureShipped } from '#core/objective/constant/feature'
import {
  TASK_POOL,
  TASK_REWARD_HOURS,
  TASK_REWARD_MINIMUM,
  TASK_WEEKLY_MINIMUM_FACTOR,
  TaskDefinition,
  TASKS_PER_PERIOD
} from '#core/objective/constant/task'
import {
  ObjectiveReward,
  TaskKind
} from '#core/objective/type'

/** 32-bit FNV-1a hash of a string. */
function hashSeed(value: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** Mulberry32: small deterministic PRNG in [0, 1). */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

/** Tasks of the pool whose eligibility holds now (state metrics) and whose feature has shipped. */
export function eligibleTasks(values: ObjectiveValues): TaskDefinition[] {
  return TASK_POOL.filter(task => isFeatureShipped(task.requires) && (task.eligible === null || conditionHolds(task.eligible, values)))
}

/**
 * Deterministic draw (slice 052): the candidates shuffled with a PRNG seeded by `hash(player_id + period_key +
 * reroll_index)`, then the first `count`. Fewer when fewer are eligible.
 */
export function drawTasks({
  player_id,
  period_key,
  reroll_index,
  candidates,
  count = TASKS_PER_PERIOD,
}: {
  player_id: string
  period_key: string
  reroll_index: number
  candidates: TaskDefinition[]
  count?: number
}): TaskDefinition[] {
  const random = seededRandom(hashSeed(`${player_id}${period_key}${reroll_index}`))
  const shuffled = [ ...candidates ]
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1))
    const swap = shuffled[index]
    shuffled[index] = shuffled[other]
    shuffled[other] = swap
  }
  return shuffled.slice(0, count)
}

export const taskTarget = (task: TaskDefinition, kind: TaskKind): number => kind === 'daily' ? task.daily : task.weekly

/** Reward fixed at draw time: 30 min (daily) / 4 h (weekly) of hourly production, with minimums. */
export function taskReward({
  hourly,
  kind,
}: {
  hourly: Required<ObjectiveReward>
  kind: TaskKind
}): ObjectiveReward {
  const hours = TASK_REWARD_HOURS[kind]
  const factor = kind === 'daily' ? 1 : TASK_WEEKLY_MINIMUM_FACTOR
  const reward: ObjectiveReward = {}
  for (const resource of [
    'plastic',
    'mushroom',
    'plasma',
    'water',
  ] as const) {
    const amount = Math.max(TASK_REWARD_MINIMUM[resource] * factor, Math.round(hourly[resource] * hours))
    if (amount > 0) {
      reward[resource] = amount
    }
  }
  return reward
}
