import { vi } from 'vitest'
import { Factory } from '#adapter/factory'
import type { JobQueue } from '#app/port/job-queue'
import type { Repository } from '#app/port/repository/generic'
import { AppService } from '#app/service'
import { ProductionService } from '#app/service/production'
import type { BattleEntity } from '#core/combat/entity/battle'
import { NEUTRAL_COMBAT_MODIFIERS } from '#core/combat/type/battle-stack'
import type { CombatStrategy } from '#core/combat/value/combat-strategy'
import type { ReportInterceptionMetadata } from '#core/troop/interception/constant'
import type { ReportEntity } from '#core/communication/report/entity'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import { TechnologyCode } from '#core/technology/constant/code'
import type { TroopCode } from '#core/troop/constant/code'
import type { MovementAction } from '#core/troop/constant/movement-action'
import { TroopError } from '#core/troop/error'
import { MovementEntity } from '#core/troop/movement/entity'
import type { FieldPost } from '#core/troop/post/entity'
import { FieldPostService } from '#core/troop/post/service'
import { encodePath } from '#core/world/path/encoding'
import type { Coordinates } from '#core/world/value/coordinates'
import type { Resource } from '#shared/resource'
import { MapWorld } from '#app/test-support/map-world'

const NOTHING: Resource = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

/** Cells of a straight run along a row or a column (both ends included). */
export const straightPath = (from: Coordinates, to: Coordinates): Coordinates[] => {
  const cells = [ from ]
  let current = from
  while (current.x !== to.x || current.y !== to.y) {
    current = {
      x: current.x + Math.sign(to.x - current.x),
      y: current.y + Math.sign(to.y - current.y),
    }
    cells.push(current)
  }
  return cells
}

/**
 * In-memory world for the field control specs (slice 068): the 064 map world plus movements with stored paths and
 * timed legs (the open-ground route port times them), battles, interception reports, the jobs of a halt, a
 * redirection and an encounter, and the services a field battle reads.
 */
export class FieldWorld extends MapWorld {
  battles: BattleEntity[] = []
  interception_reports: { report: ReportEntity, metadata: ReportInterceptionMetadata }[] = []
  stocks = new Map<string, Resource>()

  install(): this {
    super.install()
    const job = (name: string) => vi.fn(async (args: unknown) => {
      this.jobs.push({
        name,
        args,
      })
      return 'job'
    })
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      scheduleFieldPostExpire: job('field-post.expire'),
      scheduleTroopMovementFinish: job('troop.movement.finish'),
      cancelTroopMovementFinish: job('troop.movement.finish:cancel'),
      scheduleFieldEncounter: job('field.encounter'),
      scheduleTerritoryPassage: job('territory.passage'),
      getPendingTroopMovementFinish: vi.fn(async () => null),
    } as unknown as JobQueue)
    vi.spyOn(ProductionService, 'getCityWarehousesCapacity').mockResolvedValue({
      plastic: 1_000_000,
      mushroom: 1_000_000,
    })
    vi.spyOn(ProductionService, 'getOutpostWarehousesCapacity').mockResolvedValue({
      plastic: 1_000_000,
      mushroom: 1_000_000,
    })
    vi.spyOn(AppService, 'getCombatModifiers').mockResolvedValue(NEUTRAL_COMBAT_MODIFIERS)
    vi.spyOn(AppService, 'getTechnologyLevels').mockImplementation((async ({
      player_id, codes,
    }: { player_id: string, codes: TechnologyCode[] }) => Object.fromEntries(codes.map(code => [
      code,
      code === TechnologyCode.DETECTION ? this.detection.get(player_id) ?? 0 : 0,
    ]))) as never)
    return this
  }

  /** A movement under way along `cells`, timed from `started_at` to `arrive_at`, with its troops. */
  addMovement({
    id,
    player_id,
    action,
    cells,
    started_at,
    arrive_at,
    troops,
    resources = NOTHING,
    combat_strategy = null,
    target_movement_id = null,
    exchange_trade_id = null,
  }: {
    id: string
    player_id: string
    action: MovementAction
    cells: Coordinates[]
    started_at: number
    arrive_at: number
    troops: { code: TroopCode, count: number }[]
    resources?: Resource
    combat_strategy?: CombatStrategy | null
    target_movement_id?: string | null
    exchange_trade_id?: string | null
  }): MovementEntity {
    const movement = MovementEntity.create({
      id,
      player_id,
      action,
      origin: cells[0],
      destination: cells[cells.length - 1],
      path: encodePath(cells),
      started_at,
      arrive_at,
      resources,
      combat_strategy,
      target_movement_id,
      exchange_trade_id,
    })
    this.movements.set(movement.id, movement)
    for (const troop of troops) {
      this.addTroops(player_id, cells[0], troop.code, troop.count, movement.id)
    }
    return movement
  }

  /** A field post of `player_id` on `coordinates` holding `troops`. */
  addPost({
    id,
    player_id,
    coordinates,
    troops,
    at,
    stance = 'hold',
    combat_strategy = null,
    intercept_movement_id = null,
    intercept_meet_at = null,
  }: {
    id: string
    player_id: string
    coordinates: Coordinates
    troops: { code: TroopCode, count: number }[]
    at: number
    stance?: FieldPost['stance']
    combat_strategy?: CombatStrategy | null
    intercept_movement_id?: string | null
    intercept_meet_at?: number | null
  }): FieldPost {
    const post: FieldPost = {
      ...FieldPostService.create({
        id,
        player_id,
        cell_id: this.cellAt(coordinates).id,
        coordinates,
        at,
      }),
      stance,
      combat_strategy,
      intercept_movement_id,
      intercept_meet_at,
    }
    this.posts.set(post.id, post)
    for (const troop of troops) {
      this.addTroops(player_id, coordinates, troop.code, troop.count)
    }
    return post
  }

  /** Stationary troops of `player_id` on `coordinates`, summed by code. */
  stackAt(player_id: string, coordinates: Coordinates): Partial<Record<TroopCode, number>> {
    const cell_id = this.cellAt(coordinates).id
    const stack: Partial<Record<TroopCode, number>> = {}
    for (const troop of this.troops.values()) {
      if (troop.player_id === player_id && troop.cell_id === cell_id && troop.movement_id === null && troop.count > 0) {
        stack[troop.code] = (stack[troop.code] ?? 0) + troop.count
      }
    }
    return stack
  }

  jobsNamed(name: string): unknown[] {
    return this.jobs.filter(entry => entry.name === name).map(entry => entry.args)
  }

  protected buildRepository(): Repository {
    const base = super.buildRepository() as unknown as Record<string, Record<string, unknown>>
    const movements = () => [ ...this.movements.values() ]
    const getMovement = async (movement_id: string): Promise<MovementEntity> => {
      const movement = this.movements.get(movement_id)
      if (!movement) {
        throw new Error(TroopError.MOVEMENT_NOT_FOUND)
      }
      return movement
    }
    const owned = <T extends { player_id: string }>(row: T | undefined) => row
      ? {
        ...row,
        isOwnedBy: (player_id: string) => row.player_id === player_id,
      }
      : null
    return {
      ...base,
      city: {
        ...base.city,
        searchByCell: vi.fn(async ({ cell_id }: { cell_id: string }) => owned(this.cities.find(city => city.cell_id === cell_id))),
      },
      outpost: {
        ...base.outpost,
        searchByCell: vi.fn(async ({ cell_id }: { cell_id: string }) => owned(this.outposts.find(outpost => outpost.cell_id === cell_id))),
      },
      movement: {
        ...base.movement,
        getById: vi.fn(getMovement),
        getByIdForUpdate: vi.fn(getMovement),
        updateOne: vi.fn(async (movement: MovementEntity) => {
          this.movements.set(movement.id, movement)
        }),
        listByTarget: vi.fn(async ({ target_movement_id }: { target_movement_id: string }) => movements()
          .filter(movement => movement.target_movement_id === target_movement_id)),
        listInterceptionsAimedAt: vi.fn(async ({ player_id }: { player_id: string }) => movements()
          .filter(movement => movement.target_movement_id !== null && this.movements.get(movement.target_movement_id)?.player_id === player_id)),
        listInFlight: vi.fn(async () => movements()),
      },
      field_post: {
        ...base.field_post,
        listInterceptingFor: vi.fn(async (movement_id: string) => [ ...this.posts.values() ]
          .filter(post => post.stance === 'intercept' && post.intercept_movement_id === movement_id)),
        listInterceptPostsAimedAt: vi.fn(async (player_id: string) => [ ...this.posts.values() ]
          .filter(post => post.stance === 'intercept' && post.intercept_movement_id !== null
            && this.movements.get(post.intercept_movement_id)?.player_id === player_id)),
        listAmbushesAt: vi.fn(async (cells: Coordinates[]) => [ ...this.posts.values() ]
          .filter(post => post.stance === 'ambush' && cells.some(cell => cell.x === post.coordinates.x && cell.y === post.coordinates.y))),
        listAt: vi.fn(async (cells: Coordinates[]) => [ ...this.posts.values() ]
          .filter(post => cells.some(cell => cell.x === post.coordinates.x && cell.y === post.coordinates.y))),
      },
      troop: {
        ...base.troop,
        listFieldStacks: vi.fn(async () => [ ...this.troops.values() ]
          .filter(troop => troop.movement_id === null && troop.cell_id !== null
            && !this.cities.some(city => city.cell_id === troop.cell_id)
            && !this.outposts.some(outpost => outpost.cell_id === troop.cell_id))
          .map(troop => Object.assign(troop, { coordinates: this.cellById(troop.cell_id as string).coordinates }))),
        listByMovementIds: vi.fn(async ({ movement_ids }: { movement_ids: string[] }) => [ ...this.troops.values() ]
          .filter(troop => troop.movement_id !== null && movement_ids.includes(troop.movement_id))),
      },
      battle: {
        getByMovementId: vi.fn(async (movement_id: string) => this.battles.find(battle => battle.movement_id === movement_id && battle.context === 'attack') ?? null),
        hasEncounter: vi.fn(async ({
          movement_id, post_id,
        }: { movement_id: string, post_id: string }) => this.battles.some(battle => battle.movement_id === movement_id && battle.post_id === post_id)),
        create: vi.fn(async (battle: BattleEntity) => {
          this.battles.push(battle)
        }),
      },
      report: {
        ...base.report,
        createInterceptionReport: vi.fn(async (entry: { report: ReportEntity, metadata: ReportInterceptionMetadata }) => {
          this.reports.push(entry.report)
          this.interception_reports.push(entry)
        }),
      },
      resource_stock: {
        getByCellId: vi.fn(async ({ cell_id }: { cell_id: string }) => ResourceStockEntity.create({
          id: `stock-${cell_id}`,
          cell_id,
          ...(this.stocks.get(cell_id) ?? NOTHING),
          last_plastic_gather: 0,
          last_mushroom_gather: 0,
          last_plasma_gather: 0,
          last_water_gather: 0,
        })),
        updateOne: vi.fn(async (stock: Resource & { cell_id: string }) => {
          this.stocks.set(stock.cell_id, {
            plastic: stock.plastic,
            mushroom: stock.mushroom,
            plasma: stock.plasma,
            water: stock.water,
          })
        }),
      },
    } as unknown as Repository
  }
}
