import { BuildingCode } from '#core/building/constant/code'
import { FactionCode } from '#core/faction/constant/code'
import { OutpostType } from '#core/outpost/constant/type'
import {
  getSystemAiProfile,
  SystemAiProfileId,
} from '#core/player/system/ai-profile'
import { EMPTY_SYSTEM_PLAYER_MEMORY } from '#core/player/system/memory'
import type {
  AiCell,
  AiCity,
  AiKnownCell,
  AiOutpost,
  AiState,
} from '#core/player/system/goal/type'
import { TechnologyCode } from '#core/technology/constant/code'
import { Terrain } from '#core/world/value/terrain'

let next_id = 0
const nextId = (prefix: string): string => {
  next_id += 1
  return `${prefix}-${next_id}`
}

function testAiCell(overrides: Partial<AiCell> = {}): AiCell {
  return {
    id: nextId('cell'),
    x: 50,
    y: 50,
    terrain: Terrain.PLAIN,
    features: 0,
    plastic: 1,
    mushroom: 1,
    water: 1,
    solar: 1,
    ...overrides,
  }
}

export function testKnownCell(overrides: Partial<AiKnownCell> = {}): AiKnownCell {
  return {
    ...testAiCell(),
    explored: true,
    steps: 4,
    nearest_city_id: 'city-capital',
    occupied: false,
    adjacent_to_settlement: false,
    road_near: false,
    water_near: false,
    enemy_steps: null,
    public_site: false,
    ...overrides,
  }
}

/** A city with big warehouses, plenty of stock and energy, nothing running. */
export function testAiCity(overrides: Partial<AiCity> = {}): AiCity {
  const levels = {
    [BuildingCode.RECYCLING_PLANT]: 10,
    [BuildingCode.MUSHROOM_FARM]: 10,
    [BuildingCode.SOLAR_PANEL]: 12,
    [BuildingCode.PLASTIC_WAREHOUSE]: 8,
    [BuildingCode.MUSHROOM_WAREHOUSE]: 8,
    [BuildingCode.RESEARCH_LAB]: 5,
    [BuildingCode.CLONING_FACTORY]: 2,
    ...overrides.levels,
  }
  return {
    id: 'city-capital',
    name: 'Core I',
    cell: testAiCell({
      x: 50,
      y: 50,
    }),
    is_capital: true,
    founded_at: 0,
    levels,
    projected: { ...levels },
    building_slots: 3,
    building_queue_slots: 3,
    room: 60,
    building_levels_used: 40,
    maximum_building_levels: 100,
    stock: {
      plastic: 200_000,
      mushroom: 200_000,
      plasma: 0,
      water: 0,
    },
    capacity: {
      plastic: 1_000_000,
      mushroom: 760_000,
    },
    production: {
      plastic: 12,
      mushroom: 15,
      plasma: 0,
      water: 0,
    },
    energy: 100_000,
    energy_consumption: 500,
    production_energy_ratio: 1,
    garrison: {},
    recruit_slots: 2,
    recruiting: {},
    defense: {
      capacity: 0,
      used_points: 0,
      queued_points: 0,
      building: false,
      counts: {},
      unit_costs: {},
    },
    open_orders: 0,
    shelter_level: 0,
    ...overrides,
    ...(overrides.levels && !overrides.projected ? { projected: { ...levels } } : {}),
  }
}

export function testAiOutpost(overrides: Partial<AiOutpost> = {}): AiOutpost {
  return {
    id: nextId('outpost'),
    type: OutpostType.PERMANENT,
    cell: testAiCell({
      x: 54,
      y: 50,
    }),
    troops: {},
    stock: {
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 0,
    },
    capacity: {
      plastic: 2000,
      mushroom: 1500,
    },
    incoming: {},
    seen_at: 0,
    steps: 4,
    road_near: false,
    enemy_steps: null,
    ...overrides,
  }
}

/** Alpha with one rich capital, no outpost, at the fallback pacing of day 3. */
export function testAiState(overrides: Partial<AiState> = {}): AiState {
  return {
    now: 1_000_000_000,
    player: {
      id: 'alpha',
      name: 'Alpha',
      faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
      created_at: 0,
    },
    profile: getSystemAiProfile(SystemAiProfileId.SINGULARITY_DEFAULT),
    memory: EMPTY_SYSTEM_PLAYER_MEMORY,
    cities: [ testAiCity() ],
    outposts: [],
    movements: [],
    posts: [],
    technologies: { [TechnologyCode.ARCHITECTURE]: 2 },
    projected_technologies: { [TechnologyCode.ARCHITECTURE]: 2 },
    research_slots: 2,
    movement_used: 0,
    movement_limit: 10,
    outpost_limit: 15,
    city_limit: 5,
    known_cells: [],
    settlements: [],
    incoming: [],
    wreckage: [],
    caravans: [],
    ash_night_active: false,
    market: {
      last_price: {},
      best_bid: {},
      best_ask: {},
      orders: [],
    },
    pacing: {
      reference: null,
      cities: 2,
      outposts: 7,
      building_levels: 300,
      army_power: 0,
      computed_at: 0,
    },
    own_score: 100,
    army_power: 0,
    tick_interval_ms: 60_000,
    ...overrides,
  }
}
