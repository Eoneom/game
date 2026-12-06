import { vi } from 'vitest'
import { Factory } from '#app/factory'
import { EngineGuildPort } from '#app/service/guild/engine'
import { EngineOccupationPort } from '#app/service/occupation/engine'
import { EngineRelicPort } from '#app/service/relic/engine'
import type { JobQueue } from '#app/port/job-queue'
import type { Repository } from '#app/port/repository/generic'
import type { SettlementRef } from '#app/port/repository/occupation'
import type { GatheredCredit } from '#app/port/repository/resource-stock'
import { WorldEventService } from '#app/service/world-event'
import { BuildingCode } from '#core/building/constant/code'
import { isOutsideLevelCap } from '#core/building/constant/level-cap'
import { BuildingEntity } from '#core/building/entity'
import { BuildingError } from '#core/building/error'
import { CityEntity } from '#core/city/entity'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { FactionCode } from '#core/faction/constant/code'
import { GuildCode } from '#core/guild/constant/code'
import {
  EMPTY_GUILD_PLAYER_STATE,
  type GuildMembership,
} from '#core/guild/type'
import type { RelicCode } from '#core/journal/constant/arc'
import type {
  OccupationPolicy,
  TributeStock,
} from '#core/occupation/constant'
import type { Occupation } from '#core/occupation/entity'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostEntity } from '#core/outpost/entity'
import type {
  RelicCopyRecord,
  RelicEffectRecord,
  RelicKnowledgeRecord,
} from '#core/relic/type'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import { ResourceStockError } from '#core/resources/resource-stock/error'
import { TechnologyCode } from '#core/technology/constant/code'
import { TechnologyEntity } from '#core/technology/entity'
import { TechnologyError } from '#core/technology/error'
import type { TroopCode } from '#core/troop/constant/code'
import { TroopEntity } from '#core/troop/entity'
import { CellEntity } from '#core/world/cell/entity'
import type { Coordinates } from '#core/world/value/coordinates'
import { Terrain } from '#core/world/value/terrain'
import type { CellImprovement } from '#core/terraform/type'
import type { WorldEventRecord } from '#core/world-event/type'
import type { Resource } from '#shared/resource'

interface ProductionWorldPlayer {
  id: string
  name: string
  faction_code: FactionCode
  membership: GuildMembership
}

/** Stocks are `integer` columns: the world stores what Postgres would keep of a fractional value (slice 072 §4.3). */
const integral = (stock: ResourceStockEntity): ResourceStockEntity => ResourceStockEntity.create({
  id: stock.id,
  cell_id: stock.cell_id,
  plastic: Math.round(stock.plastic),
  mushroom: Math.round(stock.mushroom),
  plasma: Math.round(stock.plasma),
  water: Math.round(stock.water),
  last_plastic_gather: stock.last_plastic_gather,
  last_mushroom_gather: stock.last_mushroom_gather,
  last_plasma_gather: stock.last_plasma_gather,
  last_water_gather: stock.last_water_gather,
})

/** The Postgres delta write of a gathering pulse (`creditGathered`), applied to the stock as it is now. */
const creditedStock = (stock: ResourceStockEntity, credit: GatheredCredit): ResourceStockEntity => integral(ResourceStockEntity.create({
  id: stock.id,
  cell_id: stock.cell_id,
  plastic: Math.max(stock.plastic, Math.min(stock.plastic + credit.gathered.plastic, credit.capacity.plastic)),
  mushroom: Math.max(stock.mushroom, Math.min(stock.mushroom + credit.gathered.mushroom, credit.capacity.mushroom)),
  plasma: stock.plasma + credit.gathered.plasma,
  water: stock.water + credit.gathered.water,
  last_plastic_gather: credit.last_plastic_gather,
  last_mushroom_gather: credit.last_mushroom_gather,
  last_plasma_gather: credit.last_plasma_gather,
  last_water_gather: credit.last_water_gather,
}))

/**
 * In-memory world for the gathering pulse and the production reads (slice 072 §4): players with factions and guilds,
 * cities with every building row, technologies, cells with improvements, stocks, permanent and temporary outposts with
 * their troops, relic copies, open occupations and world event storms. The relic, guild and occupation engines run
 * against it through `Factory`. Every repository call is counted in `calls`.
 */
export class ProductionWorld {
  readonly players = new Map<string, ProductionWorldPlayer>()
  readonly cities = new Map<string, CityEntity>()
  readonly outposts = new Map<string, OutpostEntity>()
  readonly cells = new Map<string, CellEntity>()
  readonly stocks = new Map<string, ResourceStockEntity>()
  readonly buildings = new Map<string, number>()
  readonly technologies = new Map<string, number>()
  readonly troops: TroopEntity[] = []
  readonly copies: RelicCopyRecord[] = []
  readonly live_effects: RelicEffectRecord[] = []
  readonly knowledge: RelicKnowledgeRecord[] = []
  readonly occupations = new Map<string, Occupation>()
  readonly storms: WorldEventRecord[] = []
  readonly events: { event: string, payload: Record<string, unknown> }[] = []
  readonly calls = new Map<string, number>()
  readonly repository: Repository
  private sequence = 0

  constructor() {
    this.repository = this.count(this.buildRepository())
  }

  /** Deterministic ids so the reference numbers do not depend on the run. */
  private nextId(prefix: string): string {
    this.sequence += 1
    return `${prefix}-${this.sequence}`
  }

  addPlayer({
    name,
    faction_code = FactionCode.THE_CONFEDERATION,
    guild_code = null,
    boost_steps = 0,
    technologies = {},
  }: {
    name: string
    faction_code?: FactionCode
    guild_code?: GuildCode | null
    boost_steps?: number
    technologies?: Partial<Record<TechnologyCode, number>>
  }): ProductionWorldPlayer {
    const player_id = this.nextId('player')
    const player: ProductionWorldPlayer = {
      id: player_id,
      name,
      faction_code,
      membership: {
        player_id,
        faction_code,
        system_controlled: false,
        guild_code,
        joined_at: guild_code ? 0 : null,
        left_at: null,
        change_count: 0,
        boost_steps,
        strikes: {
          at: [],
          ban_until: null,
        },
        state: { ...EMPTY_GUILD_PLAYER_STATE },
      },
    }
    this.players.set(player_id, player)
    for (const code of Object.values(TechnologyCode)) {
      this.technologies.set(`${player_id}:${code}`, technologies[code] ?? 0)
    }
    return player
  }

  private addCell({
    at,
    resource_coefficient = {
      plastic: 1,
      mushroom: 1,
      plasma: 1,
      water: 1,
    },
    solar_coefficient = 1,
    improvement,
  }: {
    at: Coordinates
    resource_coefficient?: Resource
    solar_coefficient?: number
    improvement?: CellImprovement
  }): CellEntity {
    const cell = CellEntity.create({
      id: this.nextId('cell'),
      coordinates: at,
      terrain: Terrain.PLAIN,
      resource_coefficient,
      solar_coefficient,
      improvement,
    })
    this.cells.set(cell.id, cell)
    return cell
  }

  private addStock(cell_id: string, stock: Partial<Resource>, at: number): void {
    this.stocks.set(cell_id, ResourceStockEntity.create({
      id: this.nextId('stock'),
      cell_id,
      plastic: stock.plastic ?? 0,
      mushroom: stock.mushroom ?? 0,
      plasma: stock.plasma ?? 0,
      water: stock.water ?? 0,
      last_plastic_gather: at,
      last_mushroom_gather: at,
      last_plasma_gather: at,
      last_water_gather: at,
    }))
  }

  addCity({
    player,
    name,
    at,
    buildings,
    stock = {},
    gathered_at,
    resource_coefficient,
    solar_coefficient,
    improvement,
  }: {
    player: ProductionWorldPlayer
    name: string
    at: Coordinates
    buildings: Partial<Record<BuildingCode, number>>
    stock?: Partial<Resource>
    gathered_at: number
    resource_coefficient?: Resource
    solar_coefficient?: number
    improvement?: CellImprovement
  }): CityEntity {
    const cell = this.addCell({
      at,
      resource_coefficient,
      solar_coefficient,
      improvement,
    })
    const city = CityEntity.create({
      id: this.nextId('city'),
      name,
      player_id: player.id,
      cell_id: cell.id,
      claimed_since: 0,
    })
    this.cities.set(city.id, city)
    for (const code of Object.values(BuildingCode)) {
      this.buildings.set(`${city.id}:${code}`, buildings[code] ?? 0)
    }
    this.addStock(cell.id, stock, gathered_at)
    return city
  }

  addOutpost({
    player,
    at,
    type = OutpostType.PERMANENT,
    troops,
    stock = {},
    gathered_at,
    resource_coefficient,
  }: {
    player: ProductionWorldPlayer
    at: Coordinates
    type?: OutpostType
    troops: Partial<Record<TroopCode, number>>
    stock?: Partial<Resource>
    gathered_at: number
    resource_coefficient?: Resource
  }): OutpostEntity {
    const cell = this.addCell({
      at,
      resource_coefficient,
    })
    const outpost = OutpostEntity.create({
      id: this.nextId('outpost'),
      player_id: player.id,
      cell_id: cell.id,
      type,
      claimed_since: type === OutpostType.PERMANENT ? 0 : null,
    })
    this.outposts.set(outpost.id, outpost)
    for (const [
      code,
      count,
    ] of Object.entries(troops)) {
      this.troops.push(TroopEntity.create({
        id: this.nextId('troop'),
        code: code as TroopCode,
        player_id: player.id,
        cell_id: cell.id,
        count: count ?? 0,
        movement_id: null,
      }))
    }
    this.addStock(cell.id, stock, gathered_at)
    return outpost
  }

  /** An awake copy held in the city by its owner. */
  holdRelic(relic_code: RelicCode, city: CityEntity, copy_index = 1): RelicCopyRecord {
    const copy: RelicCopyRecord = {
      id: this.nextId('copy'),
      relic_code,
      copy_index,
      state: 'held',
      dormant: false,
      player_id: city.player_id,
      city_id: city.id,
      acquired_at: 0,
      acquired_via: 'admin',
      cooldowns: {},
      last_transfer_at: null,
      rebuild_finishes_at: null,
      rebuild_cost: null,
      transit_from_city_id: null,
      transit_to_city_id: null,
      transit_arrive_at: null,
    }
    this.copies.push(copy)
    return copy
  }

  occupy({
    place,
    occupier,
    policy,
    tribute = {},
    started_at,
  }: {
    place: CityEntity | OutpostEntity
    occupier: ProductionWorldPlayer
    policy: OccupationPolicy
    tribute?: Partial<TributeStock>
    started_at: number
  }): Occupation {
    const cell = this.cells.get(place.cell_id) as CellEntity
    const occupation: Occupation = {
      id: this.nextId('occupation'),
      location_kind: place instanceof CityEntity ? 'city' : 'outpost',
      location_id: place.id,
      cell_id: place.cell_id,
      coordinates: cell.coordinates,
      owner_player_id: place.player_id,
      occupier_player_id: occupier.id,
      started_at,
      resistance: 10,
      resistance_at: started_at,
      policy,
      combat_strategy: CombatStrategy.BALANCED,
      tribute: {
        plastic: tribute.plastic ?? 0,
        mushroom: tribute.mushroom ?? 0,
        plasma: tribute.plasma ?? 0,
        water: tribute.water ?? 0,
      },
      sabotage_carry: 0,
      sabotage_pending: {},
      sabotage_reported_at: started_at,
      sabotage_reported_resistance: 10,
      revolt_cooldown_until: null,
      tribute_hauled: 0,
      start_battle_id: null,
      ended_at: null,
      end_reason: null,
    }
    this.occupations.set(occupation.id, occupation)
    return occupation
  }

  /** A « Tempête radioactive » over `center` from `starts_at` to `ends_at`, drifting when `drift` is given (slice 071). */
  addStorm({
    center,
    radius,
    starts_at,
    ends_at,
    drift,
  }: {
    center: Coordinates
    radius: number
    starts_at: number
    ends_at: number
    drift?: { heading: number, speed: number }
  }): WorldEventRecord {
    const storm: WorldEventRecord = {
      id: this.nextId('storm'),
      kind: 'environment',
      code: 'radioactive_storm',
      status: 'active',
      source: 'scheduler',
      announce_at: starts_at - 60 * 60 * 1000,
      starts_at,
      ends_at,
      finished_at: null,
      region: {
        center,
        radius,
      },
      point: null,
      params: drift ? { drift } : {},
      state: {},
      created_by_player_id: null,
      created_at: 0,
    } as WorldEventRecord
    this.storms.push(storm)
    return storm
  }

  stockOf(place: CityEntity | OutpostEntity): ResourceStockEntity {
    return this.stocks.get(place.cell_id) as ResourceStockEntity
  }

  /** Total repository calls, or those whose `repository.method` starts with `prefix`. */
  callCount(prefix = ''): number {
    return [ ...this.calls.entries() ].filter(([ key ]) => key.startsWith(prefix)).reduce((acc, [
      ,
      value,
    ]) => acc + value, 0)
  }

  install(): WorldEventService {
    vi.spyOn(Factory, 'getRepository').mockReturnValue(this.repository)
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      scheduleCityResourcesGather: vi.fn(async () => 'job'),
      scheduleOutpostResourcesGather: vi.fn(async () => 'job'),
    } as unknown as JobQueue)
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({
      emit: (event: string, payload: Record<string, unknown>) => {
        this.events.push({
          event,
          payload,
        })
        return true
      },
    } as never)
    const world_events = new WorldEventService({} as never)
    world_events.loadModifiers(this.storms, 1)
    vi.spyOn(Factory, 'getWorldEventService').mockReturnValue(world_events)
    Factory.setRelicPort(new EngineRelicPort())
    Factory.setGuildPort(new EngineGuildPort())
    Factory.setOccupationPort(new EngineOccupationPort())
    return world_events
  }

  /** Wraps every repository method so its calls are counted as `repository.method`. */
  private count(repository: Repository): Repository {
    const counted: Record<string, Record<string, unknown>> = {}
    for (const [
      name,
      methods,
    ] of Object.entries(repository as unknown as Record<string, Record<string, unknown>>)) {
      counted[name] = {}
      for (const [
        method,
        fn,
      ] of Object.entries(methods)) {
        counted[name][method] = typeof fn === 'function'
          ? (...args: unknown[]) => {
            const key = `${name}.${method}`
            this.calls.set(key, (this.calls.get(key) ?? 0) + 1)
            return (fn as (...a: unknown[]) => unknown)(...args)
          }
          : fn
      }
    }
    return counted as unknown as Repository
  }

  private buildingLevel(city_id: string, code: BuildingCode): number {
    const level = this.buildings.get(`${city_id}:${code}`)
    if (level === undefined) {
      throw new Error(BuildingError.NOT_FOUND)
    }
    return level
  }

  private technologyEntity(player_id: string, code: TechnologyCode): TechnologyEntity {
    const level = this.technologies.get(`${player_id}:${code}`)
    if (level === undefined) {
      throw new Error(TechnologyError.NOT_FOUND)
    }
    return TechnologyEntity.create({
      id: `technology-${player_id}-${code}`,
      player_id,
      code,
      level,
    })
  }

  private technologiesOf(player_id: string, codes?: TechnologyCode[]): TechnologyEntity[] {
    return Object.values(TechnologyCode)
      .filter(code => !codes || codes.length === 0 || codes.includes(code))
      .filter(code => this.technologies.has(`${player_id}:${code}`))
      .map(code => this.technologyEntity(player_id, code))
  }

  private buildingsOf(city_id: string): BuildingEntity[] {
    return Object.values(BuildingCode)
      .filter(code => this.buildings.has(`${city_id}:${code}`))
      .map(code => BuildingEntity.create({
        id: `building-${city_id}-${code}`,
        code,
        level: this.buildingLevel(city_id, code),
        city_id,
      }))
  }

  private playerOrThrow(player_id: string): ProductionWorldPlayer {
    const player = this.players.get(player_id)
    if (!player) {
      throw new Error('player:not-found')
    }
    return player
  }

  private openOccupations(): Occupation[] {
    return [ ...this.occupations.values() ].filter(occupation => occupation.ended_at === null)
  }

  private openAt(place: SettlementRef): Occupation | null {
    return this.openOccupations().find(occupation => occupation.location_kind === place.kind && occupation.location_id === place.id) ?? null
  }

  private buildRepository(): Repository {
    const cityOrThrow = (city_id: string) => {
      const city = this.cities.get(city_id)
      if (!city) {
        throw new Error('city:not-found')
      }
      return city
    }
    const outpostOrThrow = (outpost_id: string) => {
      const outpost = this.outposts.get(outpost_id)
      if (!outpost) {
        throw new Error('outpost:not-found')
      }
      return outpost
    }
    const cellOrThrow = (cell_id: string) => {
      const cell = this.cells.get(cell_id)
      if (!cell) {
        throw new Error('world:cell-not-found')
      }
      return cell
    }
    const stockOrThrow = (cell_id: string) => {
      const stock = this.stocks.get(cell_id)
      if (!stock) {
        throw new Error(ResourceStockError.NOT_FOUND)
      }
      return stock
    }
    const playerView = (player: ProductionWorldPlayer) => ({
      id: player.id,
      name: player.name,
      faction_code: player.faction_code,
    })
    const isLive = (effect: RelicEffectRecord, at: number) => effect.ends_at > at
    return {
      city: {
        get: async (city_id: string) => cityOrThrow(city_id),
        listAll: async () => [ ...this.cities.values() ],
      },
      outpost: {
        getById: async (outpost_id: string) => outpostOrThrow(outpost_id),
        listPermanent: async () => [ ...this.outposts.values() ].filter(outpost => outpost.type === OutpostType.PERMANENT),
      },
      cell: {
        getById: async (cell_id: string) => cellOrThrow(cell_id),
        listByIds: async (cell_ids: string[]) => cell_ids.flatMap(cell_id => this.cells.get(cell_id) ?? []),
      },
      building: {
        getLevel: async ({
          city_id,
          code,
        }: { city_id: string, code: BuildingCode }) => this.buildingLevel(city_id, code),
        list: async ({
          city_id,
          codes,
        }: { city_id: string, codes?: BuildingCode[] }) => this.buildingsOf(city_id)
          .filter(building => !codes || codes.length === 0 || codes.includes(building.code)),
        getTotalLevels: async ({ city_id }: { city_id: string }) => this.buildingsOf(city_id)
          .filter(building => !isOutsideLevelCap(building.code))
          .reduce((acc, building) => acc + building.level, 0),
        listByCityIds: async (city_ids: string[]) => city_ids.flatMap(city_id => this.buildingsOf(city_id)),
      },
      technology: {
        get: async ({
          player_id,
          code,
        }: { player_id: string, code: TechnologyCode }) => this.technologyEntity(player_id, code),
        getLevel: async ({
          player_id,
          code,
        }: { player_id: string, code: TechnologyCode }) => this.technologyEntity(player_id, code).level,
        list: async ({
          player_id,
          codes,
        }: { player_id: string, codes?: TechnologyCode[] }) => this.technologiesOf(player_id, codes),
        listByPlayerIds: async (player_ids: string[]) => player_ids.flatMap(player_id => this.technologiesOf(player_id)),
      },
      player: {
        get: async (player_id: string) => playerView(this.playerOrThrow(player_id)),
        listByIds: async (player_ids: string[]) => player_ids.flatMap(player_id => {
          const player = this.players.get(player_id)
          return player ? [ playerView(player) ] : []
        }),
      },
      guild: {
        getMembership: async (player_id: string) => this.playerOrThrow(player_id).membership,
        listMemberships: async (player_ids: string[]) => player_ids.flatMap(player_id => this.players.get(player_id)?.membership ?? []),
        // No « Surélévation » in this world: the city read leaves no level out of the cap.
        listRaisedCodes: async () => [],
      },
      relic: {
        listByPlayer: async ({ player_id }: { player_id: string }) => this.copies.filter(copy => copy.player_id === player_id && copy.state !== 'unclaimed'),
        listByPlayerIds: async (player_ids: string[]) => this.copies.filter(copy => copy.player_id !== null && player_ids.includes(copy.player_id) && copy.state !== 'unclaimed'),
        listLiveEffects: async ({
          player_id,
          at,
        }: { player_id: string, at: number }) => this.live_effects.filter(effect => effect.player_id === player_id && isLive(effect, at)),
        listLiveEffectsByPlayerIds: async ({
          player_ids,
          at,
        }: { player_ids: string[], at: number }) => this.live_effects.filter(effect => player_ids.includes(effect.player_id) && isLive(effect, at)),
        listKnowledge: async ({ player_id }: { player_id: string }) => this.knowledge.filter(entry => entry.player_id === player_id),
        listKnowledgeByPlayerIds: async (player_ids: string[]) => this.knowledge.filter(entry => player_ids.includes(entry.player_id)),
      },
      occupation: {
        findOpenAt: async (place: SettlementRef) => this.openAt(place),
        listOpenAt: async (places: SettlementRef[]) => places.flatMap(place => this.openAt(place) ?? []),
        listOpenByOwner: async (player_id: string) => this.openOccupations().filter(occupation => occupation.owner_player_id === player_id),
        listOpenByOwners: async (player_ids: string[]) => this.openOccupations().filter(occupation => player_ids.includes(occupation.owner_player_id)),
        save: async (occupation: Occupation) => {
          this.occupations.set(occupation.id, occupation)
        },
        saveTributes: async (rows: { id: string, tribute: TributeStock }[]) => {
          for (const row of rows) {
            const occupation = this.occupations.get(row.id) as Occupation
            this.occupations.set(row.id, {
              ...occupation,
              tribute: row.tribute,
            })
          }
        },
      },
      resource_stock: {
        getByCellId: async ({ cell_id }: { cell_id: string }) => stockOrThrow(cell_id),
        listByCellIds: async (cell_ids: string[]) => cell_ids.flatMap(cell_id => this.stocks.get(cell_id) ?? []),
        updateOne: async (stock: ResourceStockEntity) => {
          this.stocks.set(stock.cell_id, integral(stock))
        },
        creditGathered: async (credits: GatheredCredit[]) => {
          for (const credit of credits) {
            const stock = [ ...this.stocks.values() ].find(candidate => candidate.id === credit.stock_id)
            if (stock) {
              this.stocks.set(stock.cell_id, creditedStock(stock, credit))
            }
          }
        },
      },
      troop: {
        listInCell: async ({
          cell_id,
          player_id,
        }: { cell_id: string, player_id: string }) => this.troops.filter(troop => troop.cell_id === cell_id && troop.player_id === player_id),
        listByCellIds: async (cell_ids: string[]) => this.troops.filter(troop => troop.cell_id !== null && cell_ids.includes(troop.cell_id)),
      },
    } as unknown as Repository
  }
}
