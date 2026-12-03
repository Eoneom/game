import { BuildingCode } from '../../building/constant/code'
import { TechnologyCode } from '../../technology/constant/code'
import { TroopRole } from '../../troop/constant/role'
import type { ObjectiveCondition } from '../condition'
import type { ObjectiveFeature } from './feature'
import type { ObjectiveReward } from '../type'

export const GUIDE_STEP_CODES = [
  'guide_recycling',
  'guide_farm',
  'guide_energy',
  'guide_storage',
  'guide_lab',
  'guide_architecture',
  'guide_architecture_2',
  'guide_cloning',
  'guide_scouts',
  'guide_explore',
  // Slice 064: « Pousser plus loin », a first hop from a reconnaissance.
  'guide_reconnaissance',
  'guide_site',
  'guide_journal',
  'guide_outpost',
  'guide_outpost_work',
  'guide_carriers',
  'guide_transport',
  'guide_command_center',
  'guide_guild',
  'guide_wall',
  'guide_water',
  'guide_trading_post',
  'guide_trade',
  'guide_alliance',
  'guide_garrison',
  'guide_victory',
] as const

export type GuideStepCode = typeof GUIDE_STEP_CODES[number]

type GuideStep = {
  code: GuideStepCode
  condition: ObjectiveCondition
  reward: ObjectiveReward
  /** « Passer cette étape » after 30 minutes active. */
  skippable: boolean
  /** Skipped automatically while this feature has not shipped. */
  requires?: ObjectiveFeature
  /**
   * Step added to a line players had already started: whoever closed (claimed or skipped) this later step before the
   * addition is past it. When the line reaches it for them, it closes at once: `completed` (reward to claim) when
   * its condition holds, `skipped` otherwise, so it never stands in front of their current step.
   */
  passed_with?: GuideStepCode
}

/** Social and optional steps can be skipped once active for this long. */
export const GUIDE_SKIP_DELAY_MS = 30 * 60 * 1000

/** Backfill: a player with fewer satisfied steps than this keeps them claimable (newcomer). */
export const GUIDE_BACKFILL_VETERAN_STEPS = 8

const building = (code: BuildingCode, target: number): ObjectiveCondition => ({
  kind: 'state',
  metric: `building_level:${code}`,
  target,
})

const technology = (code: TechnologyCode, target: number): ObjectiveCondition => ({
  kind: 'state',
  metric: `technology_level:${code}`,
  target,
})

const troops = (role: TroopRole, target: number): ObjectiveCondition => ({
  kind: 'state',
  metric: `troops_owned:${role}`,
  target,
})

const reward = (plastic: number, mushroom: number, plasma = 0, water = 0): ObjectiveReward => ({
  plastic,
  mushroom,
  ...(plasma ? { plasma } : {}),
  ...(water ? { water } : {}),
})

/** The 25 ordered steps of the Guide (slices 052 / 056); French titles and hints live in the web translations. */
export const GUIDE_STEPS: GuideStep[] = [
  {
    code: 'guide_recycling',
    condition: building(BuildingCode.RECYCLING_PLANT, 2),
    reward: reward(300, 200),
    skippable: false,
  },
  {
    code: 'guide_farm',
    condition: building(BuildingCode.MUSHROOM_FARM, 2),
    reward: reward(200, 300),
    skippable: false,
  },
  {
    code: 'guide_energy',
    condition: building(BuildingCode.SOLAR_PANEL, 2),
    reward: reward(300, 300),
    skippable: false,
  },
  {
    code: 'guide_storage',
    condition: {
      kind: 'all',
      conditions: [
        building(BuildingCode.PLASTIC_WAREHOUSE, 1),
        building(BuildingCode.MUSHROOM_WAREHOUSE, 1),
      ],
    },
    reward: reward(400, 400),
    skippable: false,
  },
  {
    code: 'guide_lab',
    condition: building(BuildingCode.RESEARCH_LAB, 1),
    reward: reward(500, 500),
    skippable: false,
  },
  {
    code: 'guide_architecture',
    condition: technology(TechnologyCode.ARCHITECTURE, 1),
    reward: reward(600, 600),
    skippable: false,
  },
  {
    code: 'guide_architecture_2',
    condition: technology(TechnologyCode.ARCHITECTURE, 2),
    reward: reward(800, 800),
    skippable: false,
  },
  {
    code: 'guide_cloning',
    condition: building(BuildingCode.CLONING_FACTORY, 1),
    reward: reward(1000, 1000),
    skippable: false,
  },
  {
    code: 'guide_scouts',
    condition: troops(TroopRole.SCOUT, 3),
    reward: reward(800, 800),
    skippable: false,
  },
  {
    code: 'guide_explore',
    condition: {
      kind: 'counter',
      counter: 'explorations_finished',
      target: 1,
    },
    reward: reward(1000, 1000),
    skippable: false,
  },
  {
    code: 'guide_reconnaissance',
    condition: {
      kind: 'counter',
      counter: 'reconnaissance_hops',
      target: 1,
    },
    reward: reward(1000, 1000),
    skippable: false,
    passed_with: 'guide_site',
  },
  {
    code: 'guide_site',
    condition: {
      kind: 'counter',
      counter: 'site_events_resolved',
      target: 1,
    },
    reward: reward(1200, 1200),
    skippable: false,
    requires: 'exploration_sites',
  },
  {
    code: 'guide_journal',
    condition: {
      kind: 'counter',
      counter: 'fragments_found',
      target: 1,
    },
    reward: reward(1200, 1200),
    skippable: false,
    requires: 'exploration_sites',
  },
  // The outpost loop: claim a cell with any unit, make it permanent and station gatherers there, then carriers
  // bring the harvest home.
  {
    code: 'guide_outpost',
    condition: {
      kind: 'counter',
      counter: 'outposts_founded',
      target: 1,
    },
    reward: reward(1500, 1500),
    skippable: false,
  },
  {
    code: 'guide_outpost_work',
    condition: {
      kind: 'state',
      metric: 'outposts_worked',
      target: 1,
    },
    reward: reward(1500, 1500),
    skippable: false,
    passed_with: 'guide_transport',
  },
  {
    code: 'guide_carriers',
    condition: troops(TroopRole.CARRIER, 2),
    reward: reward(1500, 1500),
    skippable: false,
  },
  {
    code: 'guide_transport',
    condition: {
      kind: 'counter',
      counter: 'transports_delivered',
      target: 1,
    },
    reward: reward(2000, 2000),
    skippable: false,
  },
  {
    code: 'guide_command_center',
    condition: building(BuildingCode.COMMAND_CENTER, 1),
    reward: reward(2000, 2000),
    skippable: false,
  },
  // Slice 056: « Choisir une guilde » (a choice, so it may be skipped).
  {
    code: 'guide_guild',
    condition: {
      kind: 'state',
      metric: 'in_guild',
      target: 1,
    },
    reward: reward(2000, 2000, 0, 200),
    skippable: true,
  },
  {
    code: 'guide_wall',
    condition: building(BuildingCode.CITY_WALL, 1),
    reward: reward(2000, 2000, 50),
    skippable: false,
  },
  {
    code: 'guide_water',
    condition: building(BuildingCode.WATER_PURIFIER, 1),
    reward: reward(2500, 2500, 0, 50),
    skippable: false,
  },
  {
    code: 'guide_trading_post',
    condition: building(BuildingCode.TRADING_POST, 1),
    reward: reward(2500, 2500, 0, 100),
    skippable: false,
  },
  {
    code: 'guide_trade',
    condition: {
      kind: 'counter',
      counter: 'trades_filled',
      target: 1,
    },
    reward: reward(3000, 3000, 0, 150),
    skippable: true,
  },
  {
    code: 'guide_alliance',
    condition: {
      kind: 'state',
      metric: 'in_alliance',
      target: 1,
    },
    reward: reward(3000, 3000, 0, 200),
    skippable: true,
  },
  {
    code: 'guide_garrison',
    condition: troops(TroopRole.COMBAT, 10),
    reward: reward(3000, 3000, 100),
    skippable: false,
  },
  {
    code: 'guide_victory',
    condition: {
      kind: 'any',
      conditions: [
        {
          kind: 'counter',
          counter: 'attacks_won',
          target: 1,
        },
        {
          kind: 'counter',
          counter: 'defenses_held',
          target: 1,
        },
      ],
    },
    reward: reward(4000, 4000, 200, 200),
    skippable: true,
  },
]

export const GUIDE_STEP_COUNT = GUIDE_STEPS.length

/** 0-based index of a step in the line, -1 when unknown. */
export const guideStepIndex = (code: string): number => GUIDE_STEPS.findIndex(step => step.code === code)
