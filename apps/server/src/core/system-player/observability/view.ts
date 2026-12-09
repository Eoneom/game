/** What the AI observability reads send. Relative imports only: re-exported by the API client (slice 073). */
import type { Resource } from '../../../shared/resource'
import type { BuildingCode } from '../../building/constant/code'
import type { DefenseCode } from '../../defense/constant/code'
import type { OutpostType } from '../../outpost/constant/type'
import type { TechnologyCode } from '../../technology/constant/code'
import type { TroopCode } from '../../troop/constant/code'
import type { MovementAction } from '../../troop/constant/movement-action'
import type { Coordinates } from '../../world/value/coordinates'
import type { UpkeepStatus } from '../../troop/view'

/** Plastic and mushroom warehouse caps, as the API client's `WarehouseCapacity`. */
type WarehouseCapacity = {
  plastic: number
  mushroom: number
}

export type AdminSystemPlayerTroopCount = {
  code: TroopCode
  count: number
}

export type AdminSystemPlayerDefenseCount = {
  code: DefenseCode
  count: number
}

export type AdminSystemPlayerPendingRecruitment = {
  troop_code: TroopCode
  finish_at: number
  remaining_count: number
}

export type AdminSystemPlayerCitySummary = {
  id: string
  name: string
  coordinates: Coordinates
  resources: Resource
  earnings_per_second: Resource
  energy: number
  energy_consumption: number
  production_energy_ratio: number
  warehouses_capacity: WarehouseCapacity
  warehouse_space_remaining: WarehouseCapacity
  troops: AdminSystemPlayerTroopCount[]
  pending_recruitment: AdminSystemPlayerPendingRecruitment | null
  /** City defense stacks with at least one unit (slice 029). */
  defenses: AdminSystemPlayerDefenseCount[]
}

export type AdminSystemPlayerOutpostSummary = {
  id: string
  type: OutpostType
  coordinates: Coordinates
  resources: Resource
  earnings_per_second: Resource
  warehouses_capacity: WarehouseCapacity
  warehouse_space_remaining: WarehouseCapacity
  troops: AdminSystemPlayerTroopCount[]
}

export type AdminSystemPlayerBuildingLevel = {
  code: BuildingCode
  level: number
}

export type AdminSystemPlayerCityBuildings = {
  city_id: string
  city_name: string
  buildings: AdminSystemPlayerBuildingLevel[]
}

export type AdminSystemPlayerTechnologyLevel = {
  code: TechnologyCode
  level: number
}

export type AdminSystemPlayerOngoingMovement = {
  id: string
  action: MovementAction
  origin: Coordinates
  destination: Coordinates
  arrive_at: number
  resources: Resource
  troops: AdminSystemPlayerTroopCount[]
}

/** One goal of the AI planner (slice 058 §9); labels carry `[b:code]`, `[t:code]`, `[u:code]`, `[d:code]`, `[r:code]` tokens. */
export type AdminSystemPlayerGoal = {
  code: string
  priority: number
  /** `active`, `saving`, `blocked` or `done`. */
  status: string
  reason: string
  next_step: string | null
  chain: { label: string, met: boolean, missing?: string }[]
}

export type AdminSystemPlayerPacing = {
  reference: {
    player_id: string
    name: string
    score: number
    cities: number
    building_levels: number
    army_power: number
  } | null
  targets: {
    cities: number
    outposts: number
    building_levels: number
    army_power: number
  }
  current: {
    cities: number
    outposts: number
    building_levels: number
    army_power: number
  }
  computed_at: number
}

export type AdminSystemPlayerDecision = {
  at: number
  goal: string
  label: string
  result: 'success' | 'skipped'
  reason?: string
}

/** Goals, pacing, last decisions and memory of an AI empire (slice 058 §9). */
export type AdminSystemPlayerBrain = {
  goals: AdminSystemPlayerGoal[]
  pacing: AdminSystemPlayerPacing | null
  decisions: AdminSystemPlayerDecision[]
  reserved_city_site: Coordinates | null
  threats: {
    attacker_name: string | null
    target: Coordinates
    strength: number
    seen_at: number
    is_horde: boolean
  }[]
  attackers: { name: string, attacks: number, last_at: number, captured: boolean }[]
  abandoned: { coordinates: Coordinates, reason: string, at: number }[]
  /** Slice 077 §6: the stored troop upkeep, its share of city mushroom production and the affordable army power. */
  upkeep?: AdminSystemPlayerUpkeep | null
}

export type AdminSystemPlayerUpkeep = {
  rate_per_hour: number
  mushroom_production_per_hour: number
  /** `null` with upkeep and no production. */
  share: number | null
  status: UpkeepStatus
  /** `null` when unbounded. */
  affordable_army_power: number | null
}

export type AdminSystemPlayerStatsSnapshot = {
  player_id: string
  player_name: string
  cities: AdminSystemPlayerCitySummary[]
  outposts: AdminSystemPlayerOutpostSummary[]
  technologies: AdminSystemPlayerTechnologyLevel[]
  ongoing_movements: AdminSystemPlayerOngoingMovement[]
  buildings_by_city: AdminSystemPlayerCityBuildings[]
  /** Movements owned by the player against the command-center cap (slice 028). */
  movement_used: number
  movement_limit: number
  /** Absent before the first AI tick. */
  brain?: AdminSystemPlayerBrain
  updated_at: number
}
