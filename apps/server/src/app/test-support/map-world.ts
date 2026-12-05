import { vi } from 'vitest'
import { Factory } from '#adapter/factory'
import { EngineFogPort } from '#app/service/fog/engine'
import type { JobQueue } from '#app/port/job-queue'
import type { Repository } from '#app/port/repository/generic'
import type {
  MapSighting,
  PlayerContact,
  ReportContact,
  ReportMap,
  StoredMap,
} from '#app/port/repository/map-knowledge'
import { WorldCellCache } from '#app/query/world/world-cells'
import { AppService } from '#app/service'
import type { ReportEntity } from '#core/communication/report/entity'
import { FactionCode } from '#core/faction/constant/code'
import { OutpostType } from '#core/outpost/constant/type'
import type { Site } from '#core/site/type'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import { TroopEntity } from '#core/troop/entity'
import type { MovementEntity } from '#core/troop/movement/entity'
import type { FieldPost } from '#core/troop/post/entity'
import { CellEntity } from '#core/world/cell/entity'
import { MapKnowledge } from '#core/world/fog/knowledge'
import type { Coordinates } from '#core/world/value/coordinates'
import { Terrain } from '#core/world/value/terrain'

/** Side of the plain world the specs play on (every other cell of the 400 × 400 grid is sea). */
const MAP_WORLD_SIDE = 40

interface WorldPlayer {
  id: string
  name: string
  faction_code: FactionCode
  system_controlled: boolean
}

interface StoredRow {
  knowledge: MapKnowledge
  revision: number
  mapped_count: number
}

const key = ({
  x, y
}: Coordinates): string => `${x}:${y}`

const inBounds = (coordinates: Coordinates, bounds: { min_x: number, max_x: number, min_y: number, max_y: number }) =>
  coordinates.x >= bounds.min_x && coordinates.x <= bounds.max_x && coordinates.y >= bounds.min_y && coordinates.y <= bounds.max_y

/**
 * In-memory world for the fog specs (slice 064): a 40 × 40 plain, players, cities, outposts, field posts, troops,
 * movements, public sites and alliances, with the engine fog port bound and the bitmaps, sightings and contacts kept
 * as the Postgres repository keeps them.
 */
export class MapWorld {
  cells = new Map<string, CellEntity>()
  players = new Map<string, WorldPlayer>()
  maps = new Map<string, StoredRow>()
  sightings: MapSighting[] = []
  contacts: PlayerContact[] = []
  report_maps = new Map<string, ReportMap>()
  contact_reports = new Map<string, ReportContact>()
  cities: { id: string, player_id: string, name: string, cell_id: string }[] = []
  outposts: { id: string, player_id: string, cell_id: string, type: OutpostType }[] = []
  posts = new Map<string, FieldPost>()
  troops = new Map<string, TroopEntity>()
  movements = new Map<string, MovementEntity>()
  sites: Site[] = []
  reports: ReportEntity[] = []
  alliances = new Map<string, string[]>()
  detection = new Map<string, number>()
  events: { name: string, payload: unknown }[] = []
  counters: { player_id: string, counter: string, delta: number }[] = []
  jobs: { name: string, args: unknown }[] = []
  repository: Repository

  constructor() {
    for (let y = 1; y <= MAP_WORLD_SIDE; y += 1) {
      for (let x = 1; x <= MAP_WORLD_SIDE; x += 1) {
        const cell = CellEntity.create({
          id: `cell-${x}-${y}`,
          coordinates: {
            x,
            y,
          },
          terrain: Terrain.PLAIN,
          resource_coefficient: {
            plastic: 1,
            mushroom: 1,
            plasma: 0,
            water: 1,
          },
          solar_coefficient: 1,
        })
        this.cells.set(key(cell.coordinates), cell)
      }
    }
    this.repository = this.buildRepository()
  }

  /** Binds the world: repositories, engine fog port, job queue, event bus and recorder. */
  install(): this {
    WorldCellCache.reset()
    vi.spyOn(Factory, 'getRepository').mockReturnValue(this.repository)
    Factory.setFogPort(new EngineFogPort())
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      scheduleFieldPostExpire: vi.fn(async (args: unknown) => {
        this.jobs.push({
          name: 'field-post.expire',
          args,
        })
        return 'job'
      }),
      scheduleTroopMovementFinish: vi.fn(async (args: unknown) => {
        this.jobs.push({
          name: 'troop.movement.finish',
          args,
        })
        return 'job'
      }),
    } as unknown as JobQueue)
    vi.spyOn(Factory.getEventBus(), 'emit').mockImplementation(((name: string, payload: unknown) => {
      this.events.push({
        name,
        payload,
      })
      return true
    }) as never)
    Factory.setObjectiveRecorder({
      count: async ({
        player_id, counter, delta = 1,
      }: { player_id: string, counter: string, delta?: number }) => {
        this.counters.push({
          player_id,
          counter,
          delta,
        })
      },
      notify: async () => undefined,
    } as never)
    vi.spyOn(AppService, 'getTacticalPropulsionLevel').mockResolvedValue(0)
    vi.spyOn(AppService, 'getLogisticsModifier').mockResolvedValue({
      transport_capacity: 1,
      non_combat_speed: 1,
    })
    vi.spyOn(AppService, 'getRelicSpeedMultiplier').mockResolvedValue(1)
    vi.spyOn(AppService, 'getGuildSpeedMultiplier').mockResolvedValue(1)
    vi.spyOn(AppService, 'getRelicEffects').mockResolvedValue([])
    return this
  }

  cellAt(coordinates: Coordinates): CellEntity {
    const cell = this.cells.get(key(coordinates))
    if (!cell) {
      throw new Error(`no cell at ${key(coordinates)}`)
    }
    return cell
  }

  addPlayer(player_id: string, {
    faction_code = FactionCode.THE_CONFEDERATION,
    system_controlled = false,
  }: { faction_code?: FactionCode, system_controlled?: boolean } = {}): void {
    this.players.set(player_id, {
      id: player_id,
      name: `name-${player_id}`,
      faction_code,
      system_controlled,
    })
  }

  addCity(id: string, player_id: string, coordinates: Coordinates): void {
    this.cities.push({
      id,
      player_id,
      name: `Ville ${id}`,
      cell_id: this.cellAt(coordinates).id,
    })
  }

  addOutpost(id: string, player_id: string, coordinates: Coordinates, type = OutpostType.TEMPORARY): void {
    this.outposts.push({
      id,
      player_id,
      cell_id: this.cellAt(coordinates).id,
      type,
    })
  }

  addTroops(player_id: string, coordinates: Coordinates, code: TroopCode, count: number, movement_id: string | null = null): TroopEntity {
    const troop = TroopEntity.create({
      id: `troop-${this.troops.size + 1}`,
      player_id,
      cell_id: movement_id ? null : this.cellAt(coordinates).id,
      code,
      count,
      movement_id,
    })
    this.troops.set(troop.id, troop)
    return troop
  }

  addPublicSite(id: string, coordinates: Coordinates, tier: 1 | 2 | 3 = 1): void {
    this.sites.push({
      id,
      kind: 'public',
      type: 'bunker' as Site['type'],
      cell_id: this.cellAt(coordinates).id,
      coordinates,
      tier,
      visits_left: 3,
      owner_player_id: null,
      chain_id: null,
      chain_step: null,
      relic_code: null,
      world_event_id: null,
      spawned_at: 0,
      expires_at: null,
      depleted_at: null,
    })
  }

  ally(alliance_id: string, player_ids: string[]): void {
    this.alliances.set(alliance_id, player_ids)
  }

  knows(player_id: string, coordinates: Coordinates): boolean {
    return this.maps.get(player_id)?.knowledge.has(coordinates) ?? false
  }

  mappedCount(player_id: string): number {
    return this.maps.get(player_id)?.mapped_count ?? 0
  }

  eventsNamed(name: string): unknown[] {
    return this.events.filter(event => event.name === name).map(event => event.payload)
  }

  protected storedMap(player_id: string): StoredMap {
    const row = this.maps.get(player_id)
    return {
      player_id,
      knowledge: row?.knowledge ?? MapKnowledge.empty(),
      mapped_count: row?.mapped_count ?? 0,
      revision: row?.revision ?? 0,
      fog_notice: false,
    }
  }

  protected cellById(cell_id: string): CellEntity {
    const cell = [ ...this.cells.values() ].find(candidate => candidate.id === cell_id)
    if (!cell) {
      throw new Error(`no cell ${cell_id}`)
    }
    return cell
  }

  protected membership(player_id: string): { alliance_id: string } | null {
    for (const [
      alliance_id,
      members,
    ] of this.alliances) {
      if (members.includes(player_id)) {
        return { alliance_id }
      }
    }
    return null
  }

  protected buildRepository(): Repository {
    const settlementsInBounds = <T extends { cell_id: string }>(rows: T[], bounds: { min_x: number, max_x: number, min_y: number, max_y: number }) => rows
      .map(row => ({
        row,
        coordinates: this.cellById(row.cell_id).coordinates,
      }))
      .filter(entry => inBounds(entry.coordinates, bounds))
    return {
      cell: {
        getByBounds: vi.fn(async (bounds: { min_x: number, max_x: number, min_y: number, max_y: number }) => [ ...this.cells.values() ]
          .filter(cell => inBounds(cell.coordinates, bounds))),
        getCell: vi.fn(async ({ coordinates }: { coordinates: Coordinates }) => this.cellAt(coordinates)),
        getById: vi.fn(async (cell_id: string) => this.cellById(cell_id)),
      },
      world: { get: vi.fn(async () => null) },
      player: {
        get: vi.fn(async (player_id: string) => this.players.get(player_id)),
        listByIds: vi.fn(async (ids: string[]) => ids.map(player_id => this.players.get(player_id)).filter(Boolean)),
      },
      alliance: {
        findMembership: vi.fn(async (player_id: string) => this.membership(player_id)),
        listMembers: vi.fn(async (alliance_id: string) => (this.alliances.get(alliance_id) ?? []).map(player_id => ({ player_id }))),
        listTagsByPlayerIds: vi.fn(async () => []),
      },
      technology: {
        getLevel: vi.fn(async ({
          player_id, code,
        }: { player_id: string, code: TechnologyCode }) => code === TechnologyCode.DETECTION ? this.detection.get(player_id) ?? 0 : 0),
        list: vi.fn(async ({ player_id }: { player_id: string }) => [
          {
            code: TechnologyCode.DETECTION,
            level: this.detection.get(player_id) ?? 0,
          },
        ]),
      },
      city: {
        list: vi.fn(async ({ player_id }: { player_id: string }) => this.cities.filter(city => city.player_id === player_id)),
        listInBounds: vi.fn(async (bounds: { min_x: number, max_x: number, min_y: number, max_y: number }) => settlementsInBounds(this.cities, bounds)
          .map(entry => ({
            city: entry.row,
            coordinates: entry.coordinates,
          }))),
        searchByCell: vi.fn(async ({ cell_id }: { cell_id: string }) => this.cities.find(city => city.cell_id === cell_id) ?? null),
      },
      outpost: {
        list: vi.fn(async ({ player_id }: { player_id: string }) => this.outposts.filter(outpost => outpost.player_id === player_id)),
        listInBounds: vi.fn(async (bounds: { min_x: number, max_x: number, min_y: number, max_y: number }) => settlementsInBounds(this.outposts, bounds)
          .map(entry => ({
            outpost: entry.row,
            coordinates: entry.coordinates,
          }))),
        searchByCell: vi.fn(async ({ cell_id }: { cell_id: string }) => this.outposts.find(outpost => outpost.cell_id === cell_id) ?? null),
      },
      building: {
        sumLevelsByCityIds: vi.fn(async (ids: string[]) => ids.map(city_id => ({
          city_id,
          total: 25,
        }))),
        getTotalLevelForPlayer: vi.fn(async () => 0),
      },
      site: {
        listActivePublic: vi.fn(async () => this.sites.filter(site => site.kind === 'public')),
        listOnCell: vi.fn(async ({ cell_id }: { cell_id: string }) => this.sites.filter(site => site.cell_id === cell_id)),
        listVisible: vi.fn(async () => this.sites),
        listVisitedSiteIds: vi.fn(async () => []),
      },
      site_event: { listPendingByPlayer: vi.fn(async () => []) },
      report: {
        create: vi.fn(async (report: ReportEntity) => {
          this.reports.push(report)
        }),
      },
      troop: {
        listInCell: vi.fn(async ({
          cell_id, player_id,
        }: { cell_id: string, player_id: string }) => [ ...this.troops.values() ]
          .filter(troop => troop.cell_id === cell_id && troop.player_id === player_id && troop.movement_id === null)),
        listAllInCell: vi.fn(async ({ cell_id }: { cell_id: string }) => [ ...this.troops.values() ].filter(troop => troop.cell_id === cell_id)),
        listByMovement: vi.fn(async ({ movement_id }: { movement_id: string }) => [ ...this.troops.values() ].filter(troop => troop.movement_id === movement_id)),
        updateOne: vi.fn(async (troop: TroopEntity) => {
          this.troops.set(troop.id, troop)
        }),
        create: vi.fn(async (troop: TroopEntity) => {
          this.troops.set(troop.id, troop)
        }),
        delete: vi.fn(async (troop_id: string) => {
          this.troops.delete(troop_id)
        }),
      },
      movement: {
        create: vi.fn(async (movement: MovementEntity) => {
          this.movements.set(movement.id, movement)
        }),
        delete: vi.fn(async (movement_id: string) => {
          this.movements.delete(movement_id)
        }),
        getById: vi.fn(async (movement_id: string) => this.movements.get(movement_id)),
        list: vi.fn(async ({ player_id }: { player_id: string }) => [ ...this.movements.values() ].filter(movement => movement.player_id === player_id)),
        countByPlayer: vi.fn(async ({ player_id }: { player_id: string }) => [ ...this.movements.values() ].filter(movement => movement.player_id === player_id).length),
      },
      field_post: {
        findById: vi.fn(async (post_id: string) => this.posts.get(post_id) ?? null),
        findByIdForUpdate: vi.fn(async (post_id: string) => this.posts.get(post_id) ?? null),
        findOnCell: vi.fn(async ({
          player_id, cell_id,
        }: { player_id: string, cell_id: string }) => [ ...this.posts.values() ].find(post => post.player_id === player_id && post.cell_id === cell_id) ?? null),
        listOnCell: vi.fn(async (cell_id: string) => [ ...this.posts.values() ].filter(post => post.cell_id === cell_id)),
        listByPlayers: vi.fn(async (player_ids: string[]) => [ ...this.posts.values() ].filter(post => player_ids.includes(post.player_id))),
        listInBounds: vi.fn(async (bounds: { min_x: number, max_x: number, min_y: number, max_y: number }) => [ ...this.posts.values() ]
          .filter(post => inBounds(post.coordinates, bounds))),
        countByPlayer: vi.fn(async (player_id: string) => [ ...this.posts.values() ].filter(post => post.player_id === player_id).length),
        save: vi.fn(async (post: FieldPost) => {
          this.posts.set(post.id, post)
        }),
        delete: vi.fn(async (post_id: string) => {
          this.posts.delete(post_id)
        }),
      },
      map_knowledge: {
        get: vi.fn(async (player_id: string) => this.storedMap(player_id)),
        getMany: vi.fn(async (player_ids: string[]) => player_ids.map(player_id => this.storedMap(player_id))),
        listRevisions: vi.fn(async (player_ids: string[]) => new Map(player_ids.map(player_id => [
          player_id,
          this.maps.get(player_id)?.revision ?? 0,
        ]))),
        reveal: vi.fn(async ({
          player_id, indices,
        }: { player_id: string, indices: number[] }) => {
          const row = this.maps.get(player_id) ?? {
            knowledge: MapKnowledge.empty(),
            revision: 0,
            mapped_count: 0,
          }
          const {
            knowledge, newly,
          } = row.knowledge.reveal(indices)
          const next = {
            knowledge,
            revision: row.revision + 1,
            mapped_count: knowledge.count(),
          }
          this.maps.set(player_id, next)
          return {
            newly,
            revision: next.revision,
            mapped_count: next.mapped_count,
          }
        }),
        listSightings: vi.fn(async ({ player_ids }: { player_ids: string[] }) => this.sightings.filter(row => player_ids.includes(row.player_id))),
        replaceSightingsAt: vi.fn(async ({
          player_id, cells, rows,
        }: { player_id: string, cells: Coordinates[], rows: MapSighting[] }) => {
          const wanted = new Set(cells.map(key))
          this.sightings = [
            ...this.sightings.filter(row => row.player_id !== player_id || !wanted.has(key(row.coordinates))),
            ...rows,
          ]
        }),
        upsertSightings: vi.fn(async (rows: MapSighting[]) => {
          for (const row of rows) {
            const index = this.sightings.findIndex(other => other.player_id === row.player_id
              && key(other.coordinates) === key(row.coordinates) && other.kind === row.kind)
            if (index === -1) {
              this.sightings.push(row)
            } else if (this.sightings[index].seen_at < row.seen_at) {
              this.sightings[index] = row
            }
          }
        }),
        insertContacts: vi.fn(async (rows: PlayerContact[]) => {
          const inserted = rows.filter(row => !this.contacts.some(other => other.player_id === row.player_id
            && other.other_player_id === row.other_player_id))
          this.contacts.push(...inserted)
          return inserted
        }),
        listContactOtherIds: vi.fn(async () => new Set<string>()),
        saveReportMap: vi.fn(async ({
          report_id, map,
        }: { report_id: string, map: ReportMap }) => {
          this.report_maps.set(report_id, map)
        }),
        getReportMap: vi.fn(async (report_id: string) => this.report_maps.get(report_id) ?? null),
        saveContactReport: vi.fn(async ({
          report_id, contact,
        }: { report_id: string, contact: ReportContact }) => {
          this.contact_reports.set(report_id, contact)
        }),
        getContactReport: vi.fn(async (report_id: string) => this.contact_reports.get(report_id) ?? null),
      },
    } as unknown as Repository
  }
}
