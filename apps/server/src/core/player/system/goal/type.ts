import type {
  AttackMode,
  OccupationPolicy,
} from '#core/occupation/constant'
import type { BuildingCode } from '#core/building/constant/code'
import type { DefenseCode } from '#core/defense/constant/code'
import type { ExchangeResource } from '#core/exchange/value/resource'
import type { ExchangeSide } from '#core/exchange/value/side'
import type { FactionCode } from '#core/faction/constant/code'
import type { OutpostType } from '#core/outpost/constant/type'
import type { SystemAiProfile } from '#core/player/system/ai-profile'
import type { SystemPlayerMemory } from '#core/player/system/memory'
import type { TechnologyCode } from '#core/technology/constant/code'
import type { CombatStrategy } from '#core/combat/value/combat-strategy'
import type { MovementAction } from '#core/troop/constant/movement-action'
import type { TroopCode } from '#core/troop/constant/code'
import type { FieldPostStance } from '#core/troop/post/constant'
import type { Terrain } from '#core/world/value/terrain'
import type { Coordinates } from '#core/world/value/coordinates'
import type { Resource } from '#shared/resource'
import type { UpkeepStatus } from '#core/troop/view'

/** The goals an AI empire works toward (slice 058 §1). */
export enum AiGoalCode {
  DEFEND = 'defend',
  CORE_ECONOMY = 'core_economy',
  UNLOCK_GATHERERS = 'unlock_gatherers',
  STAFF_OUTPOSTS = 'staff_outposts',
  EXPAND_OUTPOSTS = 'expand_outposts',
  PRUNE_OUTPOSTS = 'prune_outposts',
  FOUND_CITY = 'found_city',
  GROW_CITY = 'grow_city',
  PLASMA_AND_WATER = 'plasma_and_water',
  FORTIFY = 'fortify',
  ARMY = 'army',
  RAID = 'raid',
  STRIKE_BACK = 'strike_back',
  COLLECT_WRECKAGE = 'collect_wreckage',
  TRADE = 'trade',
  /** Slice 068 §12.1: an ambush on a recent attacker's approach route. */
  AMBUSH = 'ambush',
}

/** `saving`: other goals may not spend the goal's reserve; `blocked`: its next step cannot run yet. */
export type AiGoalStatus = 'active' | 'saving' | 'blocked' | 'done'

/** Troop counts by code (zeros omitted). */
export type AiTroops = Partial<Record<TroopCode, number>>

export type AiCell = {
  id: string
  x: number
  y: number
  terrain: Terrain
  features: number
  plastic: number
  mushroom: number
  water: number
  solar: number
}

/** A cell the empire can reach (055 path within the scouting radius), with what the AI knows about it. */
export type AiKnownCell = AiCell & {
  explored: boolean
  /** Path steps (path distance / `BASE_STEP`) from the nearest own city. */
  steps: number
  nearest_city_id: string
  /** A city or outpost of anyone stands on it. */
  occupied: boolean
  /** 8-adjacent to a city or outpost of anyone (016 rule kept). */
  adjacent_to_settlement: boolean
  /** Road on the cell or a neighbour. */
  road_near: boolean
  /** Lake, sea or river within 2 cells. */
  water_near: boolean
  /** Path steps to the nearest known enemy settlement or army, `null` when none is known. */
  enemy_steps: number | null
  public_site: boolean
  /** Slice 065: claimed by another player's city or permanent outpost (no camp, outpost or city there). */
  claimed_by_other?: boolean
  /** Slice 065: share (0–1) of the 25-cell diamond around the cell that is free or the AI's own; 1 when absent. */
  territory_share?: number
}

export type AiDefenseState = {
  capacity: number
  used_points: number
  queued_points: number
  /** A fortification batch is running. */
  building: boolean
  counts: Partial<Record<DefenseCode, number>>
  unit_costs: Partial<Record<DefenseCode, Resource>>
}

export type AiCity = {
  id: string
  name: string
  cell: AiCell
  is_capital: boolean
  /** First time the AI saw this city (memory), the founding time for its own cities. */
  founded_at: number
  levels: Partial<Record<BuildingCode, number>>
  /** Levels once in-progress and queued upgrades are done. */
  projected: Partial<Record<BuildingCode, number>>
  /** Upgrades the AI may still start or queue now: free queue slots, at most `room`. */
  building_slots: number
  /**
   * Free building queue slots whatever the room: the constructions outside the level cap (Enceinte, Agrandissement,
   * slice 074) may take them in a full city.
   */
  building_queue_slots: number
  /** Building levels the city may still add: cap − used − pending levels inside the cap (slice 074). */
  room: number
  building_levels_used: number
  maximum_building_levels: number
  stock: Resource
  capacity: { plastic: number, mushroom: number }
  /** Per real second (game time scale applied). */
  production: Resource
  energy: number
  energy_consumption: number
  production_energy_ratio: number
  /** Idle own troops in the city, carriers reserved by exchange orders and routes removed. */
  garrison: AiTroops
  /** Recruitment batches the AI may still start or queue. */
  recruit_slots: number
  /** Units being recruited or queued in the city (they count as coming). */
  recruiting: AiTroops
  defense: AiDefenseState
  open_orders: number
  shelter_level: number
}

export type AiOutpost = {
  id: string
  type: OutpostType
  cell: AiCell
  /** Idle own troops on the outpost. */
  troops: AiTroops
  stock: Resource
  capacity: { plastic: number, mushroom: number }
  /** Own troops travelling to the outpost (`base` movements). */
  incoming: AiTroops
  /** First time the AI saw this outpost (memory). */
  seen_at: number
  /** Path steps to the nearest own city. */
  steps: number
  road_near: boolean
  enemy_steps: number | null
  /** Slice 065: the camp's cell lies in another player's territory: it cannot be made permanent there. */
  claimed_by_other?: boolean
}

export type AiMovement = {
  id: string
  action: MovementAction
  origin: Coordinates
  destination: Coordinates
  troops: AiTroops
  resources: Resource
  is_return: boolean
  /** Slice 068: departure, arrival, the last cell entered and the strategy (redirect checks of own attacks). */
  started_at: number
  arrive_at: number | null
  current: Coordinates | null
  combat_strategy: CombatStrategy | null
}

/** A field post of the AI (slice 068 §12.1). */
export type AiPost = {
  id: string
  stance: FieldPostStance
  coordinates: Coordinates
  troops: AiTroops
}

export type AiIncomingAttack = {
  id: string
  target_kind: 'city' | 'outpost' | 'field'
  target_id: string | null
  coordinates: Coordinates
  arrive_at: number
  origin: Coordinates | null
  attacker_player_id: string | null
  attacker_name: string | null
  /** Composition when detection reveals it, otherwise `null`. */
  troops: { code: TroopCode, count: number }[] | null
  unit_count: number | null
  is_horde: boolean
  /** Every cell of the attack's path, from Détection 2 (slice 068 §12.1); `null` below. */
  path: Coordinates[] | null
}

export type AiSpyIntel = {
  recorded_at: number
  troops: { code: TroopCode, count: number }[]
  defenses: { code: DefenseCode, count: number }[] | null
  resources: Resource | null
  shelter_hidden: Resource | null
  /** Slice 070: the militia the spy saw; `null` for older reports. */
  militia?: number | null
}

/** A settlement of another player the AI knows (explored cell or announced). */
export type AiKnownSettlement = {
  kind: 'city' | 'outpost'
  id: string
  player_id: string
  player_name: string
  faction_code: FactionCode
  is_human: boolean
  coordinates: Coordinates
  /** Straight-line distance in cells to the nearest own city. */
  distance: number
  /** Ranking-like score of the owner (034 global points). */
  owner_score: number
  /** Owner join date, `null` when unknown. */
  owner_created_at: number | null
  /** Garrison seen on the cell now (the AI reads it only through a spy report, see `intel`). */
  intel: AiSpyIntel | null
  /** Slice 070: the full militia of a city (public development) or a permanent outpost; 0 for a camp. */
  full_militia?: number
}

export type AiWreckage = {
  cell_id: string
  coordinates: Coordinates
  plastic: number
  mushroom: number
  plasma: number
  /** Straight-line distance in cells to the nearest own city. */
  distance: number
}

export type AiCaravan = {
  world_event_id: string
  coordinates: Coordinates
  resource: ExchangeResource
  /** Water per lot for the AI's faction. */
  price: number
  lots_left: number
}

export type AiOpenOrder = {
  id: string
  city_id: string
  side: ExchangeSide
  resource: ExchangeResource
  lots: number
  filled_lots: number
  price: number
  created_at: number
}

export type AiMarket = {
  last_price: Partial<Record<ExchangeResource, number>>
  best_bid: Partial<Record<ExchangeResource, number>>
  best_ask: Partial<Record<ExchangeResource, number>>
  orders: AiOpenOrder[]
}

/** The strongest human player (034 global score) and their size, or `null` without humans. */
export type AiPacingReference = {
  player_id: string
  name: string
  score: number
  cities: number
  building_levels: number
  army_power: number
}

export type AiPacingTargets = {
  reference: AiPacingReference | null
  cities: number
  outposts: number
  building_levels: number
  army_power: number
  computed_at: number
}

/** The empire's troop upkeep as the last `troop.upkeep` tick stored it (slice 077), per game hour. */
export type AiUpkeep = {
  rate_per_hour: number
  raw_rate_per_hour: number
  mushroom_production_per_hour: number
  status: UpkeepStatus
}

/** Everything one tick knows about one AI empire (read once, pure data). */
export type AiState = {
  now: number
  player: {
    id: string
    name: string
    faction_code: FactionCode
    created_at: number
  }
  profile: SystemAiProfile
  memory: SystemPlayerMemory
  cities: AiCity[]
  outposts: AiOutpost[]
  movements: AiMovement[]
  /** Own field posts (slice 068). */
  posts: AiPost[]
  technologies: Partial<Record<TechnologyCode, number>>
  /** Levels once the running and queued research is done. */
  projected_technologies: Partial<Record<TechnologyCode, number>>
  research_slots: number
  movement_used: number
  movement_limit: number
  outpost_limit: number
  city_limit: number
  known_cells: AiKnownCell[]
  settlements: AiKnownSettlement[]
  incoming: AiIncomingAttack[]
  wreckage: AiWreckage[]
  caravans: AiCaravan[]
  /** An « Nuit des cendres » is running (053). */
  ash_night_active: boolean
  market: AiMarket
  pacing: AiPacingTargets
  /** The AI's own ranking-like score (034 global points). */
  own_score: number
  army_power: number
  /** Real milliseconds between two ticks (evacuations wait for the last ticks before an attack). */
  tick_interval_ms: number
  /** Slice 077: absent before the first upkeep tick (and in older specs): no upkeep rule applies. */
  upkeep?: AiUpkeep
}

/** Where a step runs: one upgrade queue per city, one research queue, one recruitment queue per city, … */
export type AiQueue =
  | { kind: 'building', city_id: string }
  | { kind: 'research' }
  | { kind: 'recruit', city_id: string }
  | { kind: 'defense', city_id: string }
  | { kind: 'movement' }
  | { kind: 'bourse', city_id: string }
  | { kind: 'instant' }

export type AiMoveTroops = { code: TroopCode, count: number }[]

export type AiStep =
  | { kind: 'upgrade', city_id: string, building: BuildingCode, level: number }
  | { kind: 'research', city_id: string, technology: TechnologyCode, level: number }
  | { kind: 'recruit', city_id: string, troop: TroopCode, count: number }
  | { kind: 'defense', city_id: string, defense: DefenseCode, count: number }
  | { kind: 'explore', origin: Coordinates, destination: Coordinates, troops: AiMoveTroops }
  /** `base` movement: claim a cell, staff an outpost, escort a founder, move a garrison. */
  | {
    kind: 'base'
    purpose: 'claim' | 'staff' | 'found' | 'evacuate' | 'reinforce' | 'return'
    origin: Coordinates
    destination: Coordinates
    troops: AiMoveTroops
  }
  | { kind: 'make_permanent', outpost_id: string }
  | { kind: 'settle', outpost_id: string }
  | { kind: 'abandon', outpost_id: string, reason: string, at: Coordinates }
  | { kind: 'transport', origin: Coordinates, destination: Coordinates, troops: AiMoveTroops, resources: Resource }
  | { kind: 'spy', origin: Coordinates, destination: Coordinates, troops: AiMoveTroops }
  | {
    kind: 'attack'
    origin: Coordinates
    destination: Coordinates
    troops: AiMoveTroops
    strategy: CombatStrategy
    target_player_id: string
    /** Slice 070: « Piller » or « Occuper » toward a settlement; raid when omitted. */
    attack_mode?: AttackMode
  }
  | { kind: 'collect', origin: Coordinates, destination: Coordinates, troops: AiMoveTroops }
  | { kind: 'order', city_id: string, side: ExchangeSide, resource: ExchangeResource, lots: number, price: number }
  | { kind: 'cancel_order', order_id: string }
  | { kind: 'caravan', origin: Coordinates, destination: Coordinates, troops: AiMoveTroops, resources: Resource }
  /** Slice 068 §12.1: meet an incoming attack on its path; the server picks the meeting cell. */
  | { kind: 'intercept', origin: Coordinates, target_movement_id: string, troops: AiMoveTroops, strategy: CombatStrategy }
  /** Slice 068 §12.1: wait in ambush on an attacker's approach route. */
  | { kind: 'ambush', origin: Coordinates, destination: Coordinates, troops: AiMoveTroops, strategy: CombatStrategy }
  /** Slice 068 §12.1: an own attack sent home instead (« Modifier »). */
  | { kind: 'redirect', movement_id: string, destination: Coordinates, action: 'base' }
  /** Slice 068 §12.1: a leftover `hold` post goes home (« Rentrer »). */
  | { kind: 'post_return', post_id: string }
  /** Slice 070 §8: the occupier's tribute policy, haul and withdrawal; the owner's revolt. */
  | { kind: 'occupation_policy', occupation_id: string, policy: OccupationPolicy }
  | { kind: 'occupation_haul', occupation_id: string, troops: AiMoveTroops, destination: Coordinates }
  | { kind: 'occupation_withdraw', occupation_id: string }
  | { kind: 'revolt', occupation_id: string, strategy: CombatStrategy }
  /** Slice 077 §6: « Démobiliser » combat units of a city garrison in Shortage. */
  | { kind: 'disband', city_id: string, troop: TroopCode, count: number }

export type AiStepKind = AiStep['kind']

/** A step a goal proposes, with what the planner needs to place it. */
export type AiCandidateStep = {
  step: AiStep
  queue: AiQueue
  /** City whose stock pays for it. */
  pay_city_id?: string
  cost?: Resource
  /** Troops it takes out of a city or outpost garrison (by location cell id). */
  uses_troops?: { cell_id: string, troops: AiMoveTroops }
  /** Raises income (producers, warehouses, solar): may spend below another goal's reserve. */
  raises_income?: boolean
  /** Short French label for the admin view. */
  label: string
}

export type AiChainStepView = {
  label: string
  met: boolean
  /** What is missing (level, resource, troop), French. */
  missing?: string
}

export type AiGoalPlan = {
  code: AiGoalCode
  priority: number
  status: AiGoalStatus
  /** Why the goal is in this status (French). */
  reason: string
  chain: AiChainStepView[]
  steps: AiCandidateStep[]
  /** Resources this goal keeps for itself (per city) while `saving`. */
  reserve?: { city_id: string, resources: Resource }
}

/** A step the planner placed, in execution order. */
export type AiPlannedStep = AiCandidateStep & {
  goal: AiGoalCode
}

export type AiSkippedStep = {
  goal: AiGoalCode
  label: string
  reason: string
}

export type AiPlan = {
  goals: AiGoalPlan[]
  steps: AiPlannedStep[]
  skipped: AiSkippedStep[]
}
