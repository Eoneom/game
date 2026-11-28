import { BuildingCode } from '../../building/constant/code'
import { TechnologyCode } from '../../technology/constant/code'
import { TroopRole } from '../../troop/constant/role'
import type { ObjectiveCondition } from '../condition'
import type { CounterCode } from '../counter'
import type { ObjectiveFeature } from './feature'

export const TASK_CODES = [
  'task_build',
  'task_research',
  'task_recruit',
  'task_fortify',
  'task_explore',
  'task_sites',
  'task_transport',
  'task_trade',
  'task_spy',
  'task_raid',
  'task_loot',
  'task_solidarity',
  'task_salvage',
] as const

export type TaskCode = typeof TASK_CODES[number]

export type TaskDefinition = {
  code: TaskCode
  counter: CounterCode
  daily: number
  weekly: number
  /** State condition that must hold at draw time; `null` = always eligible. */
  eligible: ObjectiveCondition | null
  requires?: ObjectiveFeature
}

/** Tasks drawn per period. */
export const TASKS_PER_PERIOD = 3

/** Production share paid by a task: 30 min (daily) and 4 h (weekly) of the player's own hourly production. */
export const TASK_REWARD_HOURS = {
  daily: 0.5,
  weekly: 4,
} as const

/** Minimum daily reward; weekly minimums are 4 times this. */
export const TASK_REWARD_MINIMUM = {
  plastic: 500,
  mushroom: 500,
  plasma: 0,
  water: 0,
} as const

export const TASK_WEEKLY_MINIMUM_FACTOR = 4

const building = (code: BuildingCode, target = 1): ObjectiveCondition => ({
  kind: 'state',
  metric: `building_level:${code}`,
  target,
})

const troops = (role: TroopRole, target = 1): ObjectiveCondition => ({
  kind: 'state',
  metric: `troops_owned:${role}`,
  target,
})

/** The pool tasks are drawn from (slice 052), in a fixed order (the draw shuffles it). */
export const TASK_POOL: TaskDefinition[] = [
  {
    code: 'task_build',
    counter: 'buildings_finished',
    daily: 3,
    weekly: 15,
    eligible: null,
  },
  {
    code: 'task_research',
    counter: 'research_finished',
    daily: 1,
    weekly: 5,
    eligible: building(BuildingCode.RESEARCH_LAB),
  },
  {
    code: 'task_recruit',
    counter: 'troops_recruited',
    daily: 20,
    weekly: 150,
    eligible: building(BuildingCode.CLONING_FACTORY),
  },
  {
    code: 'task_fortify',
    counter: 'defenses_built',
    daily: 5,
    weekly: 40,
    eligible: {
      kind: 'all',
      conditions: [
        building(BuildingCode.CITY_WALL),
        {
          kind: 'state',
          metric: `technology_level:${TechnologyCode.FORTIFICATION}`,
          target: 1,
        },
      ],
    },
  },
  {
    code: 'task_explore',
    counter: 'explorations_finished',
    daily: 2,
    weekly: 10,
    eligible: troops(TroopRole.SCOUT),
  },
  {
    code: 'task_sites',
    counter: 'sites_explored',
    daily: 1,
    weekly: 5,
    eligible: troops(TroopRole.SCOUT),
    requires: 'exploration_sites',
  },
  {
    code: 'task_transport',
    counter: 'transports_delivered',
    daily: 2,
    weekly: 10,
    eligible: troops(TroopRole.CARRIER),
  },
  {
    code: 'task_trade',
    counter: 'trades_filled',
    daily: 1,
    weekly: 5,
    eligible: building(BuildingCode.TRADING_POST),
  },
  {
    code: 'task_spy',
    counter: 'spy_missions',
    daily: 1,
    weekly: 5,
    eligible: {
      kind: 'state',
      metric: `technology_level:${TechnologyCode.ESPIONAGE}`,
      target: 1,
    },
  },
  {
    code: 'task_raid',
    counter: 'attacks_won',
    daily: 1,
    weekly: 5,
    eligible: troops(TroopRole.COMBAT, 10),
  },
  {
    code: 'task_loot',
    counter: 'loot_taken',
    daily: 5000,
    weekly: 50_000,
    eligible: {
      kind: 'all',
      conditions: [
        troops(TroopRole.COMBAT, 10),
        troops(TroopRole.CARRIER),
      ],
    },
  },
  {
    code: 'task_solidarity',
    counter: 'reinforcements_arrived',
    daily: 1,
    weekly: 3,
    eligible: {
      kind: 'state',
      metric: 'in_alliance',
      target: 1,
    },
  },
  {
    code: 'task_salvage',
    counter: 'wreckage_collected',
    daily: 5000,
    weekly: 50_000,
    eligible: troops(TroopRole.CARRIER),
    requires: 'wreckage',
  },
]

export const findTask = (code: string): TaskDefinition | undefined => TASK_POOL.find(task => task.code === code)
