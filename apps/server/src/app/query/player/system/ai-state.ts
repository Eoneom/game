import { Factory } from '#app/factory'
import { AppService } from '#app/service'
import { ProductionService } from '#app/service/production'
import { WorldCellCache } from '#app/query/world/world-cells'
import { BuildingListQuery } from '#query/building/list'
import { CityGetQuery } from '#query/city/get'
import { DefenseListQuery } from '#query/defense/list'
import { OutpostListQuery } from '#query/outpost/list'
import { TechnologyListQuery } from '#query/technology/list'
import { TroopListQuery } from '#query/troop/list'
import { TroopMovementIncomingQuery } from '#query/troop/movement/incoming'
import { BuildingCode } from '#core/building/constant/code'
import { BUILDING_UPGRADE_QUEUE_LIMIT } from '#core/building/constant/upgrade-queue'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import type { DefenseCode } from '#core/defense/constant/code'
import { ExchangeResource } from '#core/exchange/value/resource'
import { ExchangeSide } from '#core/exchange/value/side'
import { ExchangeService } from '#core/exchange/service'
import type { FactionCode } from '#core/faction/constant/code'
import { CityService } from '#core/city/service'
import { resolveSystemAiProfile } from '#core/player/system/ai-profile'
import {
  SYSTEM_BASE_MIN_CHEBYSHEV_FROM_SETTLEMENT,
  SYSTEM_PACING_RECOMPUTE_HOURS,
  SYSTEM_RAID_MAX_DISTANCE,
  SYSTEM_REACH_STEPS,
} from '#core/player/system/constants'
import {
  armyPower,
  outpostTarget,
  pacingBuildingLevels,
  pacingTargets,
} from '#core/player/system/goal/pacing'
import { gameHoursMs } from '#core/player/system/goal/roster'
import { cityBuildingCapacity } from '#core/player/system/goal/city'
import type {
  AiCell,
  AiCity,
  AiIncomingAttack,
  AiKnownCell,
  AiKnownSettlement,
  AiMovement,
  AiOutpost,
  AiPacingReference,
  AiPost,
  AiSpyIntel,
  AiState,
  AiTroops,
  AiUpkeep,
} from '#core/player/system/goal/type'
import { RankingService } from '#core/ranking/service'
import { upkeepStatus } from '#core/troop/upkeep'
import { gameHourMs } from '#app/service/upkeep'
import { RESEARCH_QUEUE_LIMIT } from '#core/technology/constant/research-queue'
import type { TechnologyCode } from '#core/technology/constant/code'
import type { TroopCode } from '#core/troop/constant/code'
import type { TroopEntity } from '#core/troop/entity'
import { BASE_STEP } from '#core/world/constant/terrain'
import { WORLD_SIZE } from '#core/world/constant/size'
import type { CellEntity } from '#core/world/cell/entity'
import {
  Feature,
  hasFeature,
} from '#core/world/value/feature'
import { isWaterTerrain } from '#core/world/value/terrain'
import type { Coordinates } from '#core/world/value/coordinates'
import type { Resource } from '#shared/resource'
import { loadMovementTimeline } from '#app/command/troop/movement/timeline'
import { MovementAction } from '#core/troop/constant/movement-action'
import { waypointCells } from '#core/world/path/encoding'
import { TERRITORY_RADIUS } from '#core/territory/constant'
import { TerritoryService } from '#core/territory/service'

/** Upgrades / research / recruitment batches the AI queues behind the running one. */
const SYSTEM_QUEUED_AHEAD = 2

const key = (point: { x: number, y: number }): string => `${point.x},${point.y}`

const octile = (left: { x: number, y: number }, right: { x: number, y: number }): number => {
  const dx = Math.abs(left.x - right.x)
  const dy = Math.abs(left.y - right.y)
  return Math.max(dx, dy) + 0.414 * Math.min(dx, dy)
}

function toAiCell(cell: CellEntity): AiCell {
  return {
    id: cell.id,
    x: cell.coordinates.x,
    y: cell.coordinates.y,
    terrain: cell.terrain,
    features: cell.features,
    plastic: cell.resource_coefficient.plastic,
    mushroom: cell.resource_coefficient.mushroom,
    water: cell.resource_coefficient.water,
    solar: cell.solar_coefficient,
  }
}

function troopMap(troops: { code: TroopCode, count: number }[]): AiTroops {
  const map: AiTroops = {}
  for (const troop of troops) {
    if (troop.count > 0) {
      map[troop.code] = (map[troop.code] ?? 0) + troop.count
    }
  }
  return map
}

/** The strongest human (034 global points) and every human's score, read once per tick for all AIs. */
export type HumanRanking = {
  scores: Map<string, number>
  created_at: Map<string, number | null>
  top: AiPacingReference | null
}

export async function loadHumanRanking(): Promise<HumanRanking> {
  const repository = Factory.getRepository()
  const [
    players,
    buildings,
    technologies,
    troops,
    defenses,
    cities,
  ] = await Promise.all([
    repository.ranking.listHumanPlayers(),
    repository.ranking.listHumanBuildingLevels(),
    repository.ranking.listHumanTechnologyLevels(),
    repository.ranking.listHumanTroopCounts(),
    repository.ranking.listHumanDefenseCounts(),
    repository.city.listAll(),
  ])
  const scores = new Map<string, number>()
  const created_at = new Map<string, number | null>()
  let top: AiPacingReference | null = null
  const humans = await repository.player.listByIds(players.map(player => player.id))
  for (const player of players) {
    const own_buildings = buildings.filter(entry => entry.player_id === player.id)
    const own_troops = troops.filter(entry => entry.player_id === player.id)
    const score = RankingService.scores({
      buildings: own_buildings,
      technologies: technologies.filter(entry => entry.player_id === player.id),
      troops: own_troops,
      defenses: defenses.filter(entry => entry.player_id === player.id),
      military_value: player.military_value,
    }).global
    scores.set(player.id, score)
    created_at.set(player.id, humans.find(human => human.id === player.id)?.created_at ?? null)
    if (!top || score > top.score) {
      top = {
        player_id: player.id,
        name: player.name,
        score,
        cities: cities.filter(city => city.player_id === player.id).length,
        // Slice 074: the Agrandissement is not a building level; it raises the target through the score only.
        building_levels: pacingBuildingLevels(own_buildings),
        army_power: armyPower(own_troops),
      }
    }
  }
  return {
    scores,
    created_at,
    top,
  }
}

async function loadCity({
  player_id,
  city,
  is_capital,
  founded_at,
}: {
  player_id: string
  city: { id: string, name: string }
  is_capital: boolean
  founded_at: number
}): Promise<AiCity> {
  const [
    details,
    building_list,
    troop_list,
    defense_list,
  ] = await Promise.all([
    new CityGetQuery().run({
      city_id: city.id,
      player_id,
    }),
    new BuildingListQuery().run({
      city_id: city.id,
      player_id,
    }),
    new TroopListQuery().run({
      player_id,
      location: {
        type: 'city',
        city_id: city.id,
      },
    }),
    new DefenseListQuery().run({
      city_id: city.id,
      player_id,
    }),
  ])
  const levels: Partial<Record<BuildingCode, number>> = {}
  const projected: Partial<Record<BuildingCode, number>> = {}
  let running_code: BuildingCode | null = null
  for (const building of building_list.buildings) {
    levels[building.code] = building.level
    const running = 'upgrade_at' in building
    running_code = running ? building.code : running_code
    projected[building.code] = building.level + (running ? 1 : 0)
  }
  for (const item of building_list.upgrade_queue) {
    projected[item.building_code] = (projected[item.building_code] ?? 0) + 1
  }
  // Slice 074: pending Enceinte and Agrandissement levels take no room, they are outside the level cap.
  const {
    room,
    building_slots,
    building_queue_slots,
  } = cityBuildingCapacity({
    maximum_building_levels: details.maximum_building_levels,
    building_levels_used: details.building_levels_used,
    running_code,
    queued_codes: building_list.upgrade_queue.map(item => item.building_code),
    queue_limit: BUILDING_UPGRADE_QUEUE_LIMIT,
    queued_ahead: SYSTEM_QUEUED_AHEAD,
  })
  const garrison = troopMap(ExchangeService.availableTroops({
    troops: troop_list.troops.filter(troop => troop.movement_id === null),
    reservations: [
      ...troop_list.exchange_reservations,
      ...troop_list.route_reservations,
    ],
  }))
  const recruit_slots = (troop_list.pending_recruitment ? 0 : 1)
    + Math.min(SYSTEM_QUEUED_AHEAD, Math.max(0, troop_list.recruit_queue_limit - troop_list.recruit_queue.length))
  const pending_code = troop_list.pending_recruitment
    ? troop_list.troops.find(troop => troop.id === troop_list.pending_recruitment?.troop_id)?.code ?? null
    : null
  const recruiting = troopMap([
    ...(pending_code && troop_list.pending_recruitment
      ? [
        {
          code: pending_code,
          count: troop_list.pending_recruitment.remaining_count,
        },
      ]
      : []),
    ...troop_list.recruit_queue.map(item => ({
      code: item.troop_code,
      count: item.count,
    })),
  ])
  const stock = details.resource_stock
  return {
    id: city.id,
    name: city.name,
    cell: toAiCell(details.cell),
    is_capital,
    founded_at,
    levels,
    projected,
    building_slots,
    building_queue_slots,
    room,
    building_levels_used: details.building_levels_used,
    maximum_building_levels: details.maximum_building_levels,
    stock: {
      plastic: stock.plastic,
      mushroom: stock.mushroom,
      plasma: stock.plasma,
      water: stock.water,
    },
    capacity: {
      plastic: details.warehouses_capacity.plastic,
      mushroom: details.warehouses_capacity.mushroom,
    },
    production: details.earnings_per_second,
    energy: details.energy,
    energy_consumption: details.energy_consumption,
    production_energy_ratio: details.production_energy_ratio,
    garrison,
    recruit_slots,
    recruiting,
    defense: {
      capacity: defense_list.capacity.total,
      used_points: defense_list.capacity.used,
      queued_points: defense_list.capacity.queued,
      building: defense_list.pending_build !== null || defense_list.build_queue.length > 0,
      counts: Object.fromEntries(defense_list.defenses.filter(defense => defense.count > 0).map(defense => [
        defense.code,
        defense.count,
      ])) as Partial<Record<DefenseCode, number>>,
      unit_costs: Object.fromEntries(Object.entries(defense_list.costs).map(([
        code,
        cost 
      ]) => [
        code,
        cost.resource,
      ])) as Partial<Record<DefenseCode, Resource>>,
    },
    open_orders: 0,
    shelter_level: levels[BuildingCode.UNDERGROUND_SHELTER] ?? 0,
  }
}

/**
 * Everything one AI tick needs, read once (slice 058 §1 « Snapshot »): cities, outposts, troops, movements,
 * technologies, the cells within reach (path distances from the cities), known settlements and spy reports, incoming
 * attacks, wreckage, caravans, the Bourse and the pacing targets. `null` for an empire without city.
 */
export async function collectAiState({
  player_id,
  now,
  tick_interval_ms,
  ranking,
}: {
  player_id: string
  now: number
  tick_interval_ms: number
  ranking: HumanRanking
}): Promise<AiState | null> {
  const repository = Factory.getRepository()
  const [
    player,
    memory,
    city_entities,
    upkeep_row,
  ] = await Promise.all([
    repository.player.get(player_id),
    repository.system_player_memory.get(player_id),
    repository.city.list({ player_id }),
    repository.player_upkeep.get(player_id),
  ])
  if (city_entities.length === 0) {
    return null
  }
  // Slice 077: the rates the last upkeep tick stored; none before it.
  const upkeep: AiUpkeep | undefined = upkeep_row
    ? {
      rate_per_hour: upkeep_row.rate_per_hour,
      raw_rate_per_hour: upkeep_row.raw_rate_per_hour,
      mushroom_production_per_hour: upkeep_row.mushroom_production_per_hour,
      status: upkeepStatus({
        state: upkeep_row,
        at: now,
        game_hour_ms: gameHourMs(),
      }),
    }
    : undefined
  const profile = resolveSystemAiProfile({
    player_name: player.name,
    faction_code: player.faction_code,
  })
  const created_at = player.created_at ?? now

  const cities: AiCity[] = []
  for (const [
    index,
    city,
  ] of city_entities.entries()) {
    cities.push(await loadCity({
      player_id,
      city,
      is_capital: index === 0,
      founded_at: index === 0 ? created_at : memory.city_seen_at[city.id] ?? now,
    }))
  }

  const [
    {
      technologies: technology_entries, research_queue 
    },
    outpost_list,
    outpost_capacity,
    movement_entities,
    movement_capacity,
    exploration,
    open_orders,
  ] = await Promise.all([
    new TechnologyListQuery().run({ player_id }),
    new OutpostListQuery().run({ player_id }),
    ProductionService.getOutpostWarehousesCapacity({ player_id }),
    repository.movement.list({ player_id }),
    AppService.getMovementCapacity({ player_id }),
    repository.map_knowledge.get(player_id),
    repository.exchange.listOpenByPlayer(player_id),
  ])

  const technologies: Partial<Record<TechnologyCode, number>> = {}
  const projected_technologies: Partial<Record<TechnologyCode, number>> = {}
  let researching = false
  for (const technology of technology_entries) {
    technologies[technology.code] = technology.level
    const running = 'research_at' in technology
    researching = researching || running
    projected_technologies[technology.code] = technology.level + (running ? 1 : 0)
  }
  for (const item of research_queue) {
    projected_technologies[item.technology_code] = (projected_technologies[item.technology_code] ?? 0) + 1
  }
  const research_slots = (researching ? 0 : 1) + Math.min(SYSTEM_QUEUED_AHEAD, RESEARCH_QUEUE_LIMIT - research_queue.length)

  // Movements and the troops they carry.
  const movement_troops = movement_entities.length > 0
    ? await repository.troop.listByMovementIds({ movement_ids: movement_entities.map(movement => movement.id) })
    : []
  // Slice 068 §12.1: the last cell entered, for the AI's own attacks only (redirect checks).
  const movements: AiMovement[] = await Promise.all(movement_entities.map(async movement => ({
    id: movement.id,
    action: movement.action,
    origin: movement.origin,
    destination: movement.destination,
    troops: troopMap(movement_troops.filter(troop => troop.movement_id === movement.id)),
    resources: movement.resources,
    is_return: movement.is_return,
    started_at: movement.started_at,
    arrive_at: movement.arrive_at,
    current: movement.action === MovementAction.ATTACK && !movement.is_return && movement.arrive_at !== null && movement.arrive_at > now
      ? (await loadMovementTimeline(movement)).positionAt(now).cell
      : null,
    combat_strategy: movement.combat_strategy,
  })))

  // Slice 068: own field posts and their troops.
  const post_entities = await repository.field_post.listByPlayers([ player_id ])
  const posts: AiPost[] = await Promise.all(post_entities.map(async post => ({
    id: post.id,
    stance: post.stance,
    coordinates: post.coordinates,
    troops: troopMap((await repository.troop.listInCell({
      cell_id: post.cell_id,
      player_id,
    })).filter(troop => troop.movement_id === null)),
  })))

  // Cells within reach: path distance from the nearest city (055 paths), over the world kept in memory.
  const world = await WorldCellCache.get(repository)
  const reach = new Map<string, { steps: number, city_id: string }>()
  for (const city of cities) {
    const distances = world.path_finder.reach({
      origin: {
        x: city.cell.x,
        y: city.cell.y,
      },
      max_distance: SYSTEM_REACH_STEPS * BASE_STEP,
    })
    for (const [
      cell_key,
      distance,
    ] of distances) {
      const steps = distance / BASE_STEP
      const known = reach.get(cell_key)
      if (!known || steps < known.steps) {
        reach.set(cell_key, {
          steps,
          city_id: city.id,
        })
      }
    }
  }

  const cellAt = (x: number, y: number): CellEntity | null => {
    if (x < 1 || y < 1 || x > WORLD_SIZE || y > WORLD_SIZE) {
      return null
    }
    const cell = world.cells[(y - 1) * WORLD_SIZE + (x - 1)]
    if (cell && cell.coordinates.x === x && cell.coordinates.y === y) {
      return cell
    }
    return world.cells.find(candidate => candidate.coordinates.x === x && candidate.coordinates.y === y) ?? null
  }

  // Settlements of everyone around the cities (raid distance), the owners and their spy reports.
  const bounds = cities.reduce((box, city) => ({
    min_x: Math.min(box.min_x, city.cell.x - SYSTEM_RAID_MAX_DISTANCE),
    max_x: Math.max(box.max_x, city.cell.x + SYSTEM_RAID_MAX_DISTANCE),
    min_y: Math.min(box.min_y, city.cell.y - SYSTEM_RAID_MAX_DISTANCE),
    max_y: Math.max(box.max_y, city.cell.y + SYSTEM_RAID_MAX_DISTANCE),
  }), {
    min_x: WORLD_SIZE,
    max_x: 1,
    min_y: WORLD_SIZE,
    max_y: 1,
  })
  const clamped = {
    min_x: Math.max(1, bounds.min_x),
    max_x: Math.min(WORLD_SIZE, bounds.max_x),
    min_y: Math.max(1, bounds.min_y),
    max_y: Math.min(WORLD_SIZE, bounds.max_y),
  }
  const [
    cities_around,
    outposts_around,
    public_sites,
    world_events,
    wreckage_known,
    claims,
  ] = await Promise.all([
    repository.city.listInBounds(clamped),
    repository.outpost.listInBounds(clamped),
    repository.site.listActivePublic({ at: now }),
    repository.world_event.listByStatuses([ 'active' ]),
    repository.wreckage_knowledge.listByPlayer({ player_id }),
    // Slice 065: the territory around, wide enough for the diamonds of the cells at the edge.
    Factory.getTerritoryPort().claimsInBounds({
      min_x: Math.max(1, clamped.min_x - TERRITORY_RADIUS.city),
      max_x: Math.min(WORLD_SIZE, clamped.max_x + TERRITORY_RADIUS.city),
      min_y: Math.max(1, clamped.min_y - TERRITORY_RADIUS.city),
      max_y: Math.min(WORLD_SIZE, clamped.max_y + TERRITORY_RADIUS.city),
    }),
  ])
  const claimant_of = new Map(claims.map(claim => [
    key({
      x: claim.x,
      y: claim.y,
    }),
    claim.player_id,
  ]))
  const claimedByOther = (coordinates: Coordinates): boolean => {
    const owner = claimant_of.get(key(coordinates))
    return owner !== undefined && owner !== player_id
  }
  const DIAMOND_CELLS = 2 * TERRITORY_RADIUS.city * TERRITORY_RADIUS.city + 2 * TERRITORY_RADIUS.city + 1
  const territoryShare = (coordinates: Coordinates): number => claims.length === 0
    ? 1
    : TerritoryService.claimCells(coordinates, 'city').filter(cell => !claimedByOther(cell)).length / DIAMOND_CELLS
  const settled = new Set<string>([
    ...cities_around.map(entry => key(entry.coordinates)),
    ...outposts_around.map(entry => key(entry.coordinates)),
  ])
  const site_cells = new Set(public_sites.map(site => key(site.coordinates)))
  const explored = exploration.knowledge
  const enemy_points: Coordinates[] = [
    ...cities_around.filter(entry => entry.city.player_id !== player_id).map(entry => entry.coordinates),
    ...outposts_around.filter(entry => entry.outpost.player_id !== player_id).map(entry => entry.coordinates),
  ]
  const nearestEnemy = (point: { x: number, y: number }): number | null => enemy_points.length === 0
    ? null
    : enemy_points.reduce((best, enemy) => Math.min(best, octile(point, enemy)), Infinity)

  const isNear = (x: number, y: number, radius: number, test: (cell: CellEntity) => boolean): boolean => {
    for (let dx = -radius; dx <= radius; dx += 1) {
      for (let dy = -radius; dy <= radius; dy += 1) {
        const cell = cellAt(x + dx, y + dy)
        if (cell && test(cell)) {
          return true
        }
      }
    }
    return false
  }
  const nextToSettlement = (x: number, y: number): boolean => {
    const radius = SYSTEM_BASE_MIN_CHEBYSHEV_FROM_SETTLEMENT - 1
    for (let dx = -radius; dx <= radius; dx += 1) {
      for (let dy = -radius; dy <= radius; dy += 1) {
        if ((dx !== 0 || dy !== 0) && settled.has(`${x + dx},${y + dy}`)) {
          return true
        }
      }
    }
    return false
  }

  const known_cells: AiKnownCell[] = []
  for (const [
    cell_key,
    entry,
  ] of reach) {
    const [
      x,
      y,
    ] = cell_key.split(',').map(Number)
    const cell = cellAt(x, y)
    if (!cell) {
      continue
    }
    known_cells.push({
      ...toAiCell(cell),
      explored: explored.has(cell.coordinates),
      steps: entry.steps,
      nearest_city_id: entry.city_id,
      occupied: settled.has(cell_key),
      adjacent_to_settlement: nextToSettlement(x, y),
      road_near: isNear(x, y, 1, candidate => candidate.hasFeature(Feature.ROAD)),
      water_near: isNear(x, y, 2, candidate => isWaterTerrain(candidate.terrain) || hasFeature(candidate.features, Feature.RIVER)),
      enemy_steps: nearestEnemy({
        x,
        y,
      }),
      public_site: site_cells.has(cell_key),
      claimed_by_other: claimedByOther({
        x,
        y,
      }),
      territory_share: territoryShare({
        x,
        y,
      }),
    })
  }

  // Outposts with their troops, stock and the troops heading to them.
  const outposts: AiOutpost[] = []
  for (const [
    index,
    outpost,
  ] of outpost_list.outposts.entries()) {
    const cell = outpost_list.cells[index]
    const stock = outpost_list.resource_stocks[index]
    if (!cell || !stock) {
      continue
    }
    const troops = await repository.troop.listInCell({
      cell_id: cell.id,
      player_id,
    })
    const incoming = movements
      .filter(movement => movement.destination.x === cell.coordinates.x && movement.destination.y === cell.coordinates.y)
      .reduce<AiTroops>((sum, movement) => {
        for (const [
          code,
          count,
        ] of Object.entries(movement.troops)) {
          sum[code as TroopCode] = (sum[code as TroopCode] ?? 0) + (count ?? 0)
        }
        return sum
      }, {})
    const reached = reach.get(key(cell.coordinates))
    const nearest_city = cities.reduce((best, city) => Math.min(best, octile(city.cell, cell.coordinates)), Infinity)
    outposts.push({
      id: outpost.id,
      type: outpost.type,
      cell: toAiCell(cell),
      troops: troopMap(troops.filter((troop: TroopEntity) => troop.movement_id === null)),
      stock: {
        plastic: stock.plastic,
        mushroom: stock.mushroom,
        plasma: stock.plasma,
        water: stock.water,
      },
      capacity: {
        plastic: outpost_capacity.plastic,
        mushroom: outpost_capacity.mushroom,
      },
      incoming,
      seen_at: memory.outpost_seen_at[outpost.id] ?? now,
      steps: reached?.steps ?? nearest_city * 1.25,
      road_near: isNear(cell.coordinates.x, cell.coordinates.y, 1, candidate => candidate.hasFeature(Feature.ROAD)),
      enemy_steps: nearestEnemy(cell.coordinates),
      claimed_by_other: claimedByOther(cell.coordinates),
    })
  }

  // Other players' settlements on explored cells (or announced: every human city during a « Nuit des cendres »).
  const ash_night_active = world_events.some(event => event.code === 'ash_night' && event.status === 'active')
  const foreign = [
    ...cities_around.filter(entry => entry.city.player_id !== player_id).map(entry => ({
      kind: 'city' as const,
      id: entry.city.id,
      player_id: entry.city.player_id,
      coordinates: entry.coordinates,
    })),
    ...outposts_around.filter(entry => entry.outpost.player_id !== player_id).map(entry => ({
      kind: 'outpost' as const,
      id: entry.outpost.id,
      player_id: entry.outpost.player_id,
      coordinates: entry.coordinates,
    })),
  ].filter(entry => {
    const cell = cellAt(entry.coordinates.x, entry.coordinates.y)
    return cell && (explored.has(cell.coordinates) || (ash_night_active && entry.kind === 'city' && ranking.scores.has(entry.player_id)))
  })
  const owners = foreign.length > 0
    ? await repository.player.listByIds([ ...new Set(foreign.map(entry => entry.player_id)) ])
    : []
  const spy_intel = foreign.length > 0
    ? await repository.report.listLatestSpyIntel({
      player_id,
      coordinates: foreign.map(entry => entry.coordinates),
    })
    : []

  const own_buildings = cities.flatMap(city => Object.entries(city.levels).map(([
    code,
    level 
  ]) => ({
    code: code as BuildingCode,
    level: level ?? 0,
  })))
  const all_troops = [
    ...cities.map(city => city.garrison),
    ...outposts.map(outpost => outpost.troops),
    ...movements.map(movement => movement.troops),
  ].flatMap(troops => Object.entries(troops).map(([
    code,
    count 
  ]) => ({
    code: code as TroopCode,
    count: count ?? 0,
  })))
  const own_score = RankingService.scores({
    buildings: own_buildings,
    technologies: Object.entries(technologies).map(([
      code,
      level 
    ]) => ({
      code: code as TechnologyCode,
      level: level ?? 0,
    })),
    troops: all_troops,
    defenses: cities.flatMap(city => Object.entries(city.defense.counts).map(([
      code,
      count 
    ]) => ({
      code: code as DefenseCode,
      count: count ?? 0,
    }))),
    military_value: 0,
  }).global
  const army_power = armyPower(all_troops)

  // Slice 070: the full militia of each known settlement (from public development), for raids and « Occuper ».
  const occupation_port = Factory.getOccupationPort()
  const full_militia = await Promise.all(foreign.map(entry => occupation_port.fullMilitiaFor({
    kind: entry.kind,
    id: entry.id,
  })))
  const settlements: AiKnownSettlement[] = foreign.map((entry, index) => {
    const owner = owners.find(candidate => candidate.id === entry.player_id)
    const report = spy_intel.find(intel => intel.coordinates.x === entry.coordinates.x && intel.coordinates.y === entry.coordinates.y)
    const intel: AiSpyIntel | null = report
      ? {
        recorded_at: report.recorded_at,
        troops: report.metadata.troops ?? [],
        defenses: report.metadata.defenses ?? null,
        resources: report.metadata.resources ?? null,
        shelter_hidden: null,
        militia: report.metadata.militia ?? null,
      }
      : null
    const is_human = !(owner?.system_controlled ?? true)
    return {
      kind: entry.kind,
      id: entry.id,
      player_id: entry.player_id,
      player_name: owner?.name ?? '?',
      faction_code: owner?.faction_code ?? player.faction_code,
      is_human,
      coordinates: entry.coordinates,
      distance: cities.reduce((best, city) => Math.min(best, octile(city.cell, entry.coordinates)), Infinity),
      owner_score: is_human ? ranking.scores.get(entry.player_id) ?? 0 : own_score,
      owner_created_at: is_human ? ranking.created_at.get(entry.player_id) ?? null : null,
      intel,
      full_militia: full_militia[index] ?? 0,
    }
  })

  // Incoming attacks, as the AI's Détection shows them (030).
  const incoming_views = (await new TroopMovementIncomingQuery().run({ player_id })).movements
  const attacker_names = [ ...new Set(incoming_views.map(view => view.attacker?.name).filter((name): name is string => Boolean(name))) ]
  const attackers = await Promise.all(attacker_names.map(async name => {
    try {
      return await repository.player.getByName(name)
    } catch {
      return null
    }
  }))
  // Interceptions aimed at the AI's movements are not attacks on its places (slice 068).
  const incoming: AiIncomingAttack[] = incoming_views.filter(view => view.kind !== 'interception').map(view => ({
    id: view.id,
    target_kind: view.target.kind === BattleTargetKind.CITY ? 'city' : view.target.kind === BattleTargetKind.OUTPOST ? 'outpost' : 'field',
    target_id: view.target.id,
    coordinates: view.target.coordinates,
    arrive_at: view.arrive_at,
    origin: view.origin ?? null,
    attacker_player_id: attackers.find(attacker => attacker?.name === view.attacker?.name)?.id ?? null,
    attacker_name: view.attacker?.name ?? null,
    troops: view.troops ?? null,
    unit_count: view.unit_count ?? null,
    is_horde: view.world_event_id !== null,
    // Every cell of the path, from Détection 2 (slice 068 §12.1).
    path: view.path ? waypointCells(view.path.map(([
      x,
      y,
    ]) => ({
      x,
      y,
    }))) : null,
  }))

  const caravans = world_events
    .filter(event => event.code === 'merchant_caravan' && event.status === 'active' && event.point && event.params.resource)
    .map(event => ({
      world_event_id: event.id,
      coordinates: event.point as Coordinates,
      resource: event.params.resource as ExchangeResource,
      price: event.params.prices?.[player.faction_code as FactionCode] ?? 0,
      lots_left: Math.max(0, (event.params.total_lots ?? 0) - (event.state.sold_lots ?? 0)),
    }))
    .filter(caravan => caravan.price > 0 && caravan.lots_left > 0)

  const wreckage = wreckage_known
    .filter(entry => entry.plastic + entry.mushroom + entry.plasma > 0)
    .map(entry => ({
      cell_id: entry.cell_id,
      coordinates: entry.coordinates,
      plastic: entry.plastic,
      mushroom: entry.mushroom,
      plasma: entry.plasma,
      distance: cities.reduce((best, city) => Math.min(best, octile(city.cell, entry.coordinates)), Infinity),
    }))

  // The Bourse of the AI's faction (035 / 046).
  const [
    best_levels,
    ...last_trades
  ] = await Promise.all([
    repository.exchange.bestLevels({
      faction_code: player.faction_code,
      exclude_player_id: player_id,
    }),
    ...Object.values(ExchangeResource).map(resource => repository.exchange.lastTrade({
      faction_code: player.faction_code,
      resource,
    })),
  ])
  const market = {
    last_price: Object.fromEntries(Object.values(ExchangeResource)
      .map((resource, index) => [
        resource,
        last_trades[index]?.price,
      ])
      .filter(([
        , price 
      ]) => price !== undefined)) as Partial<Record<ExchangeResource, number>>,
    best_bid: Object.fromEntries(best_levels.filter(level => level.side === ExchangeSide.BUY).map(level => [
      level.resource,
      level.price,
    ])) as Partial<Record<ExchangeResource, number>>,
    best_ask: Object.fromEntries(best_levels.filter(level => level.side === ExchangeSide.SELL).map(level => [
      level.resource,
      level.price,
    ])) as Partial<Record<ExchangeResource, number>>,
    orders: open_orders.map(order => ({
      id: order.id,
      city_id: order.city_id,
      side: order.side,
      resource: order.resource,
      lots: order.lots,
      filled_lots: order.filled_lots,
      price: order.price,
      created_at: order.created_at,
    })),
  }
  for (const city of cities) {
    city.open_orders = open_orders.filter(order => order.city_id === city.id).length
  }

  // Pacing targets, recomputed once per game hour (§7).
  const outpost_limit = outpost_list.count_limit
  const city_limit = CityService.getCountLimit()
  const stale = !memory.pacing
    || now - memory.pacing.computed_at >= gameHoursMs(SYSTEM_PACING_RECOMPUTE_HOURS)
    || (memory.pacing.reference?.player_id ?? null) !== (ranking.top?.player_id ?? null)
  const pacing = stale || !memory.pacing
    ? pacingTargets({
      reference: ranking.top,
      profile,
      ai_cities: cities.length,
      outpost_limit,
      city_limit,
      ai_age_ms: now - created_at,
      now,
    })
    : {
      ...memory.pacing,
      outposts: outpostTarget({
        cities: cities.length,
        outpost_limit,
      }),
    }

  return {
    now,
    player: {
      id: player.id,
      name: player.name,
      faction_code: player.faction_code,
      created_at,
    },
    profile,
    memory,
    cities,
    outposts,
    movements,
    posts,
    technologies,
    projected_technologies,
    research_slots,
    movement_used: movement_capacity.used,
    movement_limit: movement_capacity.limit,
    outpost_limit,
    city_limit,
    known_cells,
    settlements,
    incoming,
    wreckage,
    caravans,
    ash_night_active,
    market,
    pacing,
    own_score,
    army_power,
    tick_interval_ms,
    ...(upkeep ? { upkeep } : {}),
  }
}
