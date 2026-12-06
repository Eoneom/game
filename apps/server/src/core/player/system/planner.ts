import { isOutsideLevelCap } from '#core/building/constant/level-cap'
import { SYSTEM_MAX_ACTIONS_PER_TICK } from '#core/player/system/constants'
import { canAfford } from '#core/player/system/goal/generator'
import { gameHoursMs } from '#core/player/system/goal/roster'
import {
  AiGoalCode,
  type AiCandidateStep,
  type AiGoalPlan,
  type AiPlan,
  type AiPlannedStep,
  type AiQueue,
  type AiSkippedStep,
  type AiState,
  type AiTroops,
} from '#core/player/system/goal/type'
import type { TroopCode } from '#core/troop/constant/code'
import type { Resource } from '#shared/resource'

/** A blocked step whose resources come within this many game hours is waited for (reserve), not skipped. */
const SYSTEM_RESERVE_WAIT_HOURS = 1

type Reserve = {
  city_id: string
  resources: Resource
  /** Priority of the goal that holds it; `Infinity` for a `saving` goal. */
  priority: number
  goal: AiGoalCode
}

const queueKey = (queue: AiQueue): string => {
  switch (queue.kind) {
  case 'building':
  case 'recruit':
  case 'defense':
  case 'bourse':
    return `${queue.kind}:${queue.city_id}`
  default:
    return queue.kind
  }
}

/** Queues a goal may use many times in one plan; the others take one step per goal. */
const isSharedQueue = (queue: AiQueue): boolean => queue.kind === 'movement' || queue.kind === 'instant'

const subtract = (left: Resource, right: Resource): Resource => ({
  plastic: left.plastic - right.plastic,
  mushroom: left.mushroom - right.mushroom,
  plasma: left.plasma - right.plasma,
  water: left.water - right.water,
})

/** Game hours until `stock` covers `cost` at `production` (per real second); `Infinity` when it never does. */
function hoursToAfford(stock: Resource, cost: Resource, production: Resource): number {
  let seconds = 0
  for (const resource of [
    'plastic',
    'mushroom',
    'plasma',
    'water',
  ] as const) {
    const missing = cost[resource] - stock[resource]
    if (missing <= 0) {
      continue
    }
    if (production[resource] <= 0) {
      return Infinity
    }
    seconds = Math.max(seconds, missing / production[resource])
  }
  return seconds * 1000 / gameHoursMs(1)
}

function initialCapacities(state: AiState): Map<string, number> {
  const capacities = new Map<string, number>()
  for (const city of state.cities) {
    capacities.set(`building:${city.id}`, city.building_slots)
    capacities.set(`building-queue:${city.id}`, city.building_queue_slots)
    capacities.set(`recruit:${city.id}`, city.recruit_slots)
    capacities.set(`defense:${city.id}`, city.defense.building ? 0 : 1)
    capacities.set(`bourse:${city.id}`, 1)
  }
  capacities.set('research', state.research_slots)
  capacities.set('movement', Math.max(0, state.movement_limit - state.movement_used))
  capacities.set('instant', Infinity)
  return capacities
}

/**
 * The capacity a step is checked against: an upgrade outside the level cap (Enceinte, Agrandissement, slice 074) only
 * needs a free queue slot, every other building upgrade also needs room.
 */
function capacityKey(candidate: AiCandidateStep, queue_key: string): string {
  const step = candidate.step
  return candidate.queue.kind === 'building' && step.kind === 'upgrade' && isOutsideLevelCap(step.building)
    ? `building-queue:${candidate.queue.city_id}`
    : queue_key
}

function initialGarrisons(state: AiState): Map<string, AiTroops> {
  const garrisons = new Map<string, AiTroops>()
  for (const city of state.cities) {
    garrisons.set(city.cell.id, { ...city.garrison })
  }
  for (const outpost of state.outposts) {
    garrisons.set(outpost.cell.id, { ...outpost.troops })
  }
  return garrisons
}

function hasTroops(garrison: AiTroops | undefined, troops: { code: TroopCode, count: number }[]): boolean {
  return troops.every(troop => troop.count <= 0 || (garrison?.[troop.code] ?? 0) >= troop.count)
}

function stepIdentity(candidate: AiCandidateStep): string | null {
  const step = candidate.step
  switch (step.kind) {
  case 'upgrade':
    return `upgrade:${step.city_id}:${step.building}:${step.level}`
  case 'research':
    return `research:${step.technology}:${step.level}`
  case 'make_permanent':
  case 'settle':
  case 'abandon':
    return `outpost:${step.outpost_id}`
  case 'cancel_order':
    return `cancel:${step.order_id}`
  // Slice 068 §12.1.
  case 'intercept':
    return `intercept:${step.target_movement_id}`
  case 'redirect':
    return `redirect:${step.movement_id}`
  case 'post_return':
    return `post:${step.post_id}`
  case 'ambush':
    return 'ambush'
  case 'base':
    // A gatherer and a hauler may both head for the same outpost.
    return `base:${step.destination.x},${step.destination.y}:${step.troops.map(troop => troop.code).join('+')}`
  case 'explore':
  case 'spy':
  case 'attack':
  case 'collect':
    return `${step.kind}:${step.destination.x},${step.destination.y}`
  default:
    return null
  }
}

/**
 * Places the goals' steps (slice 058 §1): goals by priority (`defend` first), at most one step per goal on each
 * building, research, recruitment, defense and Bourse queue, any number on movements and instant actions while slots
 * last. Each placed step spends from its city's budget and takes its troops out of the garrison. A step the budget
 * cannot pay is skipped; when its resources come within an hour (or its goal is `saving`), its cost is reserved
 * against lower goals — except `defend` and the income steps of `core_economy`.
 */
export function planSystemPlayerSteps(
  state: AiState,
  goals: readonly AiGoalPlan[],
  max_steps = SYSTEM_MAX_ACTIONS_PER_TICK,
): AiPlan {
  const budgets = new Map(state.cities.map(city => [
    city.id,
    { ...city.stock },
  ]))
  const production = new Map(state.cities.map(city => [
    city.id,
    city.production,
  ]))
  const capacities = initialCapacities(state)
  const garrisons = initialGarrisons(state)
  const reserves: Reserve[] = goals
    .filter(goal => goal.status === 'saving' && goal.reserve)
    .map(goal => ({
      city_id: goal.reserve?.city_id ?? '',
      resources: goal.reserve?.resources as Resource,
      priority: Infinity,
      goal: goal.code,
    }))
  const placed = new Set<string>()
  const steps: AiPlannedStep[] = []
  const skipped: AiSkippedStep[] = []
  const ordered = [ ...goals ]
    .filter(goal => goal.status !== 'done')
    .sort((left, right) => right.priority - left.priority)

  for (const goal of ordered) {
    const used_queues = new Set<string>()
    const exempt = goal.code === AiGoalCode.DEFEND
    for (const candidate of goal.steps) {
      if (steps.length >= max_steps) {
        break
      }
      const queue_key = queueKey(candidate.queue)
      if (!isSharedQueue(candidate.queue) && used_queues.has(queue_key)) {
        continue
      }
      const identity = stepIdentity(candidate)
      if (identity && placed.has(identity)) {
        continue
      }
      if ((capacities.get(capacityKey(candidate, queue_key)) ?? 0) <= 0) {
        skipped.push({
          goal: goal.code,
          label: candidate.label,
          reason: queue_key === 'movement' ? 'plus de mouvement disponible' : 'file pleine',
        })
        used_queues.add(queue_key)
        continue
      }
      if (candidate.uses_troops && !hasTroops(garrisons.get(candidate.uses_troops.cell_id), candidate.uses_troops.troops)) {
        skipped.push({
          goal: goal.code,
          label: candidate.label,
          reason: 'troupes indisponibles',
        })
        continue
      }
      const city_id = candidate.pay_city_id
      if (candidate.cost && city_id) {
        const budget = budgets.get(city_id)
        if (!budget) {
          continue
        }
        const may_ignore_reserves = exempt || (goal.code === AiGoalCode.CORE_ECONOMY && candidate.raises_income)
        const held = may_ignore_reserves
          ? null
          : reserves
            .filter(reserve => reserve.city_id === city_id && reserve.goal !== goal.code && reserve.priority > goal.priority)
            .reduce<Resource | null>((sum, reserve) => sum ? {
              plastic: sum.plastic + reserve.resources.plastic,
              mushroom: sum.mushroom + reserve.resources.mushroom,
              plasma: sum.plasma + reserve.resources.plasma,
              water: sum.water + reserve.resources.water,
            } : { ...reserve.resources }, null)
        const available = held ? subtract(budget, held) : budget
        if (!canAfford(available, candidate.cost)) {
          const reason = canAfford(budget, candidate.cost) ? 'réserve d\'un objectif prioritaire' : 'ressources insuffisantes'
          skipped.push({
            goal: goal.code,
            label: candidate.label,
            reason,
          })
          if (!isSharedQueue(candidate.queue)) {
            used_queues.add(queue_key)
          }
          const wait = hoursToAfford(budget, candidate.cost, production.get(city_id) ?? candidate.cost)
          if (goal.status !== 'saving' && wait <= SYSTEM_RESERVE_WAIT_HOURS && !exempt) {
            reserves.push({
              city_id,
              resources: candidate.cost,
              priority: goal.priority,
              goal: goal.code,
            })
          }
          continue
        }
        budgets.set(city_id, subtract(budget, candidate.cost))
      }
      if (candidate.uses_troops) {
        const garrison = { ...garrisons.get(candidate.uses_troops.cell_id) }
        for (const troop of candidate.uses_troops.troops) {
          garrison[troop.code] = (garrison[troop.code] ?? 0) - troop.count
        }
        garrisons.set(candidate.uses_troops.cell_id, garrison)
      }
      capacities.set(queue_key, (capacities.get(queue_key) ?? 0) - 1)
      if (candidate.queue.kind === 'building') {
        // Every building step takes a queue slot (slice 074).
        const slots_key = `building-queue:${candidate.queue.city_id}`
        capacities.set(slots_key, (capacities.get(slots_key) ?? 0) - 1)
      }
      used_queues.add(queue_key)
      if (identity) {
        placed.add(identity)
      }
      steps.push({
        ...candidate,
        goal: goal.code,
      })
    }
  }

  return {
    goals: [ ...goals ].sort((left, right) => right.priority - left.priority),
    steps,
    skipped,
  }
}
