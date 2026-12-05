import { vi } from 'vitest'
import { Factory } from '#adapter/factory'
import { EngineResourceRoutePort } from '#app/service/resource-route/engine'
import { AppService } from '#app/service'
import { ProductionService } from '#app/service/production'
import type { JobQueue } from '#app/port/job-queue'
import type { Repository } from '#app/port/repository/generic'
import type { ResourceRouteRepository } from '#app/port/repository/resource-route'
import { CityEntity } from '#core/city/entity'
import { CityError } from '#core/city/error'
import type { ReportEntity } from '#core/communication/report/entity'
import type { CarrierReservation } from '#core/exchange/type'
import { FactionCode } from '#core/faction/constant/code'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostEntity } from '#core/outpost/entity'
import { OutpostError } from '#core/outpost/error'
import { PlayerEntity } from '#core/player/entity'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import type {
  ResourceRoute,
  RouteEndpoint,
  RouteLogEntry,
  RouteSkipDetail,
} from '#core/route/type'
import type { TroopCode } from '#core/troop/constant/code'
import { TroopEntity } from '#core/troop/entity'
import { TroopError } from '#core/troop/error'
import { MovementEntity } from '#core/troop/movement/entity'
import { CellEntity } from '#core/world/cell/entity'
import type { Coordinates } from '#core/world/value/coordinates'
import { Terrain } from '#core/world/value/terrain'
import { id } from '#shared/identification'
import type { Resource } from '#shared/resource'

const sameEndpoint = (a: RouteEndpoint, b: RouteEndpoint) => a.kind === b.kind && a.id === b.id

/** City warehouses of the world (plasma and water unlimited). */
export const ROUTE_WORLD_CITY_CAPACITY = 100_000
/** Outpost warehouses of the world (no water). */
const ROUTE_WORLD_OUTPOST_CAPACITY = 50_000

/**
 * In-memory world for the resource route specs (slice 061): players and alliances, cells, cities, outposts, troops,
 * stocks, movements, routes and their history, exchange reservations, reports. `bind()` installs it behind the
 * Factory with the real route engine.
 */
export class RouteWorld {
  players = new Map<string, PlayerEntity>()
  alliance_of = new Map<string, string>()
  tags = new Map<string, string>()
  cells = new Map<string, CellEntity>()
  cities = new Map<string, CityEntity>()
  outposts = new Map<string, OutpostEntity>()
  troops: TroopEntity[] = []
  stocks = new Map<string, ResourceStockEntity>()
  movements = new Map<string, MovementEntity>()
  routes = new Map<string, ResourceRoute>()
  logs: RouteLogEntry[] = []
  refusals: { player_id: string, refused_player_id: string }[] = []
  exchange_reserved: (CarrierReservation & { cell_id: string, player_id: string })[] = []
  reports: ReportEntity[] = []
  deliveries = new Map<string, { sender_player_id: string, route_name: string }>()
  battles = new Set<string>()
  movement_limit = 5
  scheduled: { movement_id: string, execute_at: number }[] = []
  events: { event: string, payload: unknown }[] = []

  addPlayer({
    name,
    faction_code = FactionCode.THE_CONFEDERATION,
  }: {
    name: string
    faction_code?: FactionCode
  }): string {
    const player = PlayerEntity.create({
      id: id(),
      name,
      faction_code,
      system_controlled: false,
    })
    this.players.set(player.id, player)
    return player.id
  }

  ally(tag: string, ...player_ids: string[]): void {
    const alliance_id = id()
    this.tags.set(alliance_id, tag)
    for (const player_id of player_ids) {
      this.alliance_of.set(player_id, alliance_id)
    }
  }

  private addCell(coordinates: Coordinates): CellEntity {
    const cell = CellEntity.create({
      id: id(),
      coordinates,
      terrain: Terrain.PLAIN,
      resource_coefficient: {
        plastic: 1,
        mushroom: 1,
        plasma: 0,
        water: 0,
      },
      solar_coefficient: 1,
    })
    this.cells.set(cell.id, cell)
    this.stocks.set(cell.id, ResourceStockEntity.create({
      id: id(),
      cell_id: cell.id,
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 0,
      last_plastic_gather: 0,
      last_mushroom_gather: 0,
      last_plasma_gather: 0,
      last_water_gather: 0,
    }))
    return cell
  }

  addCity({
    player_id,
    x,
    y,
    name = `Ville ${x}.${y}`,
  }: {
    player_id: string
    x: number
    y: number
    name?: string
  }): CityEntity {
    const cell = this.addCell({
      x,
      y,
    })
    const city = CityEntity.create({
      id: id(),
      player_id,
      name,
      cell_id: cell.id,
    })
    this.cities.set(city.id, city)
    return city
  }

  addOutpost({
    player_id,
    x,
    y,
    type = OutpostType.PERMANENT,
  }: {
    player_id: string
    x: number
    y: number
    type?: OutpostType
  }): OutpostEntity {
    const cell = this.addCell({
      x,
      y,
    })
    const outpost = OutpostEntity.create({
      id: id(),
      player_id,
      cell_id: cell.id,
      type,
    })
    this.outposts.set(outpost.id, outpost)
    return outpost
  }

  addTroops({
    player_id,
    cell_id,
    code,
    count,
  }: {
    player_id: string
    cell_id: string
    code: TroopCode
    count: number
  }): void {
    const existing = this.troops.find(troop => troop.cell_id === cell_id && troop.player_id === player_id && troop.code === code)
    if (existing) {
      this.saveTroop(TroopEntity.create({
        ...existing,
        count: existing.count + count,
      }))
      return
    }
    this.troops.push(TroopEntity.create({
      id: id(),
      player_id,
      cell_id,
      code,
      count,
      movement_id: null,
    }))
  }

  setStock(cell_id: string, resources: Partial<Resource>): void {
    const stock = this.stocks.get(cell_id) as ResourceStockEntity
    this.stocks.set(cell_id, ResourceStockEntity.create({
      ...stock,
      ...resources,
    }))
  }

  stockOf(cell_id: string): Resource {
    const stock = this.stocks.get(cell_id) as ResourceStockEntity
    return {
      plastic: stock.plastic,
      mushroom: stock.mushroom,
      plasma: stock.plasma,
      water: stock.water,
    }
  }

  stationed(player_id: string, cell_id: string, code: TroopCode): number {
    return this.troops
      .filter(troop => troop.cell_id === cell_id && troop.player_id === player_id && troop.code === code)
      .reduce((total, troop) => total + troop.count, 0)
  }

  private saveTroop(troop: TroopEntity): void {
    const index = this.troops.findIndex(candidate => candidate.id === troop.id)
    if (index >= 0) {
      this.troops[index] = troop
    } else {
      this.troops.push(troop)
    }
  }

  private cellAt(coordinates: Coordinates): CellEntity {
    const cell = [ ...this.cells.values() ].find(candidate => candidate.coordinates.x === coordinates.x
      && candidate.coordinates.y === coordinates.y)
    if (!cell) {
      throw new Error('no cell')
    }
    return cell
  }

  private originCell(route: ResourceRoute): string | null {
    return route.origin.kind === 'city'
      ? this.cities.get(route.origin.id)?.cell_id ?? null
      : this.outposts.get(route.origin.id)?.cell_id ?? null
  }

  private trim(route_id: string, keep: number): void {
    const own = this.logs.filter(entry => entry.route_id === route_id).sort((a, b) => b.at - a.at)
    const dropped = new Set(own.slice(keep).map(entry => entry.id))
    this.logs = this.logs.filter(entry => !dropped.has(entry.id))
  }

  private routeRepository(): ResourceRouteRepository {
    const clone = (route: ResourceRoute): ResourceRoute => structuredClone(route)
    return {
      create: async route => {
        this.routes.set(route.id, clone(route))
      },
      save: async route => {
        this.routes.set(route.id, clone(route))
      },
      delete: async route_id => {
        this.routes.delete(route_id)
        this.logs = this.logs.filter(entry => entry.route_id !== route_id)
        for (const movement of this.movements.values()) {
          if (movement.route_id === route_id) {
            this.movements.set(movement.id, MovementEntity.create({
              ...movement,
              route_id: null,
            }))
          }
        }
      },
      findById: async route_id => {
        const route = this.routes.get(route_id)
        return route ? clone(route) : null
      },
      listByPlayer: async player_id => [ ...this.routes.values() ].filter(route => route.player_id === player_id).map(clone),
      listActive: async () => [ ...this.routes.values() ].filter(route => route.state === 'active').map(clone),
      listByOrigin: async endpoint => [ ...this.routes.values() ].filter(route => sameEndpoint(route.origin, endpoint)).map(clone),
      listByDestination: async endpoint => [ ...this.routes.values() ].filter(route => sameEndpoint(route.destination, endpoint)).map(clone),
      listToCityOwners: async ({
        player_ids, owner_ids,
      }) => [ ...this.routes.values() ].filter(route => {
        const city = route.destination.kind === 'city' ? this.cities.get(route.destination.id) : null
        return city && player_ids.includes(route.player_id) && owner_ids.includes(city.player_id) && city.player_id !== route.player_id
      }).map(clone),
      listLeavingCell: async ({
        cell_id, player_id,
      }) => [ ...this.routes.values() ]
        .filter(route => route.player_id === player_id && this.originCell(route) === cell_id)
        .map(clone),
      repointEndpoint: async ({
        from, to,
      }) => {
        for (const route of this.routes.values()) {
          if (sameEndpoint(route.origin, from)) {
            route.origin = { ...to }
          }
          if (sameEndpoint(route.destination, from)) {
            route.destination = { ...to }
          }
        }
      },
      listReservedInCell: async ({
        cell_id, player_id, except_route_id = null,
      }) => {
        const counts = new Map<TroopCode, number>()
        for (const route of this.routes.values()) {
          if (route.player_id !== player_id || route.on_trip || route.id === except_route_id || this.originCell(route) !== cell_id) {
            continue
          }
          for (const carrier of route.carriers) {
            counts.set(carrier.code, (counts.get(carrier.code) ?? 0) + carrier.count)
          }
        }
        return [ ...counts.entries() ].map(([
          troop_code,
          count,
        ]) => ({
          troop_code,
          count,
        }))
      },
      hasMovement: async route_id => [ ...this.movements.values() ].some(movement => movement.route_id === route_id),
      hasBattleInProgress: async cell_id => this.battles.has(cell_id),
      listLog: async ({
        route_ids, limit,
      }) => route_ids.flatMap(route_id => this.logs
        .filter(entry => entry.route_id === route_id)
        .sort((a, b) => b.at - a.at)
        .slice(0, limit)),
      addTrip: async ({
        route_id, at, detail, keep,
      }) => {
        this.logs.push({
          id: id(),
          route_id,
          at,
          kind: 'trip',
          detail: { ...detail },
        })
        this.trim(route_id, keep)
      },
      completeTrip: async ({
        route_id, movement_id, detail,
      }) => {
        for (const entry of this.logs) {
          if (entry.route_id === route_id && entry.kind === 'trip' && entry.detail.movement_id === movement_id) {
            Object.assign(entry.detail, detail)
          }
        }
      },
      addSkip: async ({
        route_id, at, reason, keep,
      }) => {
        const latest = this.logs.filter(entry => entry.route_id === route_id).sort((a, b) => b.at - a.at)[0]
        if (latest?.kind === 'skip' && latest.detail.reason === reason) {
          latest.at = at
          latest.detail = {
            reason,
            count: latest.detail.count + 1,
          } satisfies RouteSkipDetail
          return
        }
        this.logs.push({
          id: id(),
          route_id,
          at,
          kind: 'skip',
          detail: {
            reason,
            count: 1,
          },
        })
        this.trim(route_id, keep)
      },
      setPaused: async ({
        route_ids, reason,
      }) => {
        for (const route_id of route_ids) {
          const route = this.routes.get(route_id)
          if (route) {
            route.state = 'paused'
            route.pause_reason = reason
          }
        }
      },
      listRefusals: async player_id => this.refusals.filter(entry => entry.player_id === player_id).map(entry => entry.refused_player_id),
      setRefusals: async ({
        player_id, refused_player_ids,
      }) => {
        this.refusals = [
          ...this.refusals.filter(entry => entry.player_id !== player_id),
          ...refused_player_ids.map(refused_player_id => ({
            player_id,
            refused_player_id,
          })),
        ]
      },
      isRefused: async ({
        player_id, refused_player_id,
      }) => this.refusals.some(entry => entry.player_id === player_id && entry.refused_player_id === refused_player_id),
      createDeliveryMetadata: async ({
        report_id, ...metadata
      }) => {
        this.deliveries.set(report_id, metadata)
      },
      getDeliveryMetadata: async report_id => this.deliveries.get(report_id) ?? null,
    }
  }

  repository(): Repository {
    return {
      player: {
        get: async (player_id: string) => this.players.get(player_id) as PlayerEntity,
        listByIds: async (ids: string[]) => ids.map(player_id => this.players.get(player_id)).filter(Boolean),
      },
      alliance: {
        findMembership: async (player_id: string) => {
          const alliance_id = this.alliance_of.get(player_id)
          return alliance_id
            ? {
              alliance_id,
              player_id,
            }
            : null
        },
        listTagsByPlayerIds: async (ids: string[]) => ids
          .filter(player_id => this.alliance_of.has(player_id))
          .map(player_id => ({
            player_id,
            alliance_id: this.alliance_of.get(player_id),
            tag: this.tags.get(this.alliance_of.get(player_id) as string),
          })),
      },
      cell: {
        getCell: async ({ coordinates }: { coordinates: Coordinates }) => this.cellAt(coordinates),
        getById: async (cell_id: string) => this.cells.get(cell_id) as CellEntity,
      },
      city: {
        get: async (city_id: string) => {
          const city = this.cities.get(city_id)
          if (!city) {
            throw new Error(CityError.NOT_FOUND)
          }
          return city
        },
        searchByCell: async ({ cell_id }: { cell_id: string }) => [ ...this.cities.values() ].find(city => city.cell_id === cell_id) ?? null,
      },
      outpost: {
        getById: async (outpost_id: string) => {
          const outpost = this.outposts.get(outpost_id)
          if (!outpost) {
            throw new Error(OutpostError.NOT_FOUND)
          }
          return outpost
        },
        searchByCell: async ({ cell_id }: { cell_id: string }) => [ ...this.outposts.values() ].find(outpost => outpost.cell_id === cell_id) ?? null,
        existsOnCell: async ({ cell_id }: { cell_id: string }) => [ ...this.outposts.values() ].some(outpost => outpost.cell_id === cell_id),
        delete: async (outpost_id: string) => {
          this.outposts.delete(outpost_id)
        },
      },
      troop: {
        listInCell: async ({
          cell_id, player_id,
        }: { cell_id: string, player_id: string }) => this.troops.filter(troop => troop.cell_id === cell_id && troop.player_id === player_id),
        listByMovement: async ({ movement_id }: { movement_id: string }) => this.troops.filter(troop => troop.movement_id === movement_id),
        create: async (troop: TroopEntity) => {
          this.saveTroop(troop)
          return troop.id
        },
        updateOne: async (troop: TroopEntity) => {
          this.saveTroop(troop)
        },
        delete: async (troop_id: string) => {
          this.troops = this.troops.filter(troop => troop.id !== troop_id)
        },
      },
      exchange: {
        listReservedInCell: async ({
          cell_id, player_id,
        }: { cell_id: string, player_id: string }) => this.exchange_reserved
          .filter(entry => entry.cell_id === cell_id && entry.player_id === player_id)
          .map(entry => ({
            troop_code: entry.troop_code,
            count: entry.count,
          })),
      },
      resource_stock: {
        getByCellId: async ({ cell_id }: { cell_id: string }) => this.stocks.get(cell_id) as ResourceStockEntity,
        updateOne: async (stock: ResourceStockEntity) => {
          this.stocks.set(stock.cell_id, stock)
        },
      },
      movement: {
        create: async (movement: MovementEntity) => {
          this.movements.set(movement.id, movement)
          return movement.id
        },
        getById: async (movement_id: string) => {
          const movement = this.movements.get(movement_id)
          if (!movement) {
            throw new Error(TroopError.MOVEMENT_NOT_FOUND)
          }
          return movement
        },
        delete: async (movement_id: string) => {
          this.movements.delete(movement_id)
        },
      },
      report: {
        create: async (report: ReportEntity) => {
          this.reports.push(report)
          return report.id
        },
      },
      resource_route: this.routeRepository(),
    } as unknown as Repository
  }

  /** Installs the world behind the Factory (repository, jobs, events) with the real route engine. */
  bind(): void {
    const repository = this.repository()
    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository)
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      scheduleTroopMovementFinish: async ({
        movement_id, execute_at,
      }: { movement_id: string, execute_at: number }) => {
        this.scheduled.push({
          movement_id,
          execute_at,
        })
        return 'job'
      },
      getPendingRouteCheck: async () => null,
    } as unknown as JobQueue)
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({
      emit: (event: string, payload: unknown) => {
        this.events.push({
          event,
          payload,
        })
        return true
      },
    } as never)
    vi.spyOn(AppService, 'getTacticalPropulsionLevel').mockResolvedValue(0)
    vi.spyOn(AppService, 'getLogisticsModifier').mockResolvedValue({
      transport_capacity: 1,
      non_combat_speed: 1,
    })
    vi.spyOn(AppService, 'getMovementCapacity').mockImplementation(async ({ player_id }) => ({
      used: [ ...this.movements.values() ].filter(movement => movement.player_id === player_id && movement.exchange_trade_id === null).length,
      limit: this.movement_limit,
      posts: 0,
    }))
    vi.spyOn(ProductionService, 'getCityWarehousesCapacity').mockResolvedValue({
      plastic: ROUTE_WORLD_CITY_CAPACITY,
      mushroom: ROUTE_WORLD_CITY_CAPACITY,
    })
    vi.spyOn(ProductionService, 'getOutpostWarehousesCapacity').mockResolvedValue({
      plastic: ROUTE_WORLD_OUTPOST_CAPACITY,
      mushroom: ROUTE_WORLD_OUTPOST_CAPACITY,
      water: 0,
    })
    Factory.setResourceRoutePort(new EngineResourceRoutePort())
  }

  /** Movements of a route (its trip or the return trip). */
  routeMovements(route_id: string): MovementEntity[] {
    return [ ...this.movements.values() ].filter(movement => movement.route_id === route_id)
  }
}
