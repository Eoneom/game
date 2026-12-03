import { vi } from 'vitest'

import { Factory } from '#adapter/factory'
import { EngineTerritoryPort } from '#adapter/territory/engine'
import type { JobQueue } from '#app/port/job-queue'
import type { Repository } from '#app/port/repository/generic'
import type {
  PassageReportEntry,
  TerritoryPostReportEntry,
} from '#app/port/repository/territory'
import type { FieldPost } from '#core/troop/post/entity'
import { CityEntity } from '#core/city/entity'
import type { ReportEntity } from '#core/communication/report/entity'
import { FactionCode } from '#core/faction/constant/code'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostEntity } from '#core/outpost/entity'
import { TechnologyCode } from '#core/technology/constant/code'
import type {
  RebaseReason,
  ReportTerritoryPassageMetadata,
  ReportTerritoryPostMetadata,
  TerritoryCell,
  TerritoryCellWithSeat,
  TerritoryClaimant,
} from '#core/territory/type'
import type { TroopEntity } from '#core/troop/entity'
import { TroopError } from '#core/troop/error'
import type { MovementEntity } from '#core/troop/movement/entity'
import { CellEntity } from '#core/world/cell/entity'
import type { Coordinates } from '#core/world/value/coordinates'
import { Terrain } from '#core/world/value/terrain'

const TERRITORY_WORLD_SIDE = 40

type Bounds = { min_x: number, max_x: number, min_y: number, max_y: number }

const key = ({
  x, y,
}: Coordinates): string => `${x}:${y}`

const inBounds = (cell: Coordinates, bounds: Bounds): boolean =>
  cell.x >= bounds.min_x && cell.x <= bounds.max_x && cell.y >= bounds.min_y && cell.y <= bounds.max_y

interface WorldPlayer {
  id: string
  name: string
  faction_code: FactionCode
  system_controlled: boolean
}

/**
 * In-memory world for the territory specs (slice 065): a 40 × 40 plain, players, cities, outposts, troops,
 * movements, alliances, Détection levels and the territory table kept as the Postgres repository keeps it, with the
 * engine territory port bound. After-commit callbacks run at once (no transaction).
 */
export class TerritoryWorld {
  cells = new Map<string, CellEntity>()
  players = new Map<string, WorldPlayer>()
  cities: CityEntity[] = []
  outposts: OutpostEntity[] = []
  territory = new Map<string, TerritoryCell>()
  passage_reports = new Map<string, PassageReportEntry>()
  /** Slice 068: field posts and stationing reports. */
  posts: FieldPost[] = []
  post_reports = new Map<string, TerritoryPostReportEntry>()
  rebase_reasons = new Map<string, { reason: RebaseReason, claimant_player_id: string | null }>()
  reports: ReportEntity[] = []
  movements = new Map<string, MovementEntity>()
  troops: TroopEntity[] = []
  alliances = new Map<string, string[]>()
  tags = new Map<string, string>()
  detection = new Map<string, number>()
  counters = new Map<string, Record<string, number>>()
  misted = new Set<string>()
  built = false
  jobs: { name: string, args: Record<string, unknown> }[] = []
  events: { name: string, payload: unknown }[] = []
  calls: string[] = []
  repository: Repository

  constructor() {
    for (let y = 1; y <= TERRITORY_WORLD_SIDE; y += 1) {
      for (let x = 1; x <= TERRITORY_WORLD_SIDE; x += 1) {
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

  /** Binds the repositories, the engine territory port, the job queue, the event bus, the recorder and the mist. */
  install(): this {
    vi.spyOn(Factory, 'getRepository').mockReturnValue(this.repository)
    Factory.setTerritoryPort(new EngineTerritoryPort())
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      scheduleTerritoryPassage: vi.fn(async (args: Record<string, unknown>) => {
        this.jobs.push({
          name: 'territory.passage',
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
        if (this.players.get(player_id)?.system_controlled) {
          return
        }
        const stored = this.counters.get(player_id) ?? {}
        stored[counter] = (stored[counter] ?? 0) + delta
        this.counters.set(player_id, stored)
      },
      notify: async () => undefined,
    } as never)
    vi.spyOn(Factory.getWorldEventService(), 'isMisted').mockImplementation((cell: Coordinates) => this.misted.has(key(cell)))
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
    system_controlled = false,
    detection = 1,
  }: { system_controlled?: boolean, detection?: number } = {}): void {
    this.players.set(player_id, {
      id: player_id,
      name: `name-${player_id}`,
      faction_code: FactionCode.THE_CONFEDERATION,
      system_controlled,
    })
    this.detection.set(player_id, detection)
  }

  /** A city written to the world (the caller then tells the port, as the commands do). */
  addCity(id: string, player_id: string, coordinates: Coordinates, claimed_since: number): CityEntity {
    const city = CityEntity.create({
      id,
      name: `Ville ${id}`,
      player_id,
      cell_id: this.cellAt(coordinates).id,
      claimed_since,
    })
    this.cities.push(city)
    return city
  }

  addOutpost(id: string, player_id: string, coordinates: Coordinates, {
    type = OutpostType.TEMPORARY,
    claimed_since = null,
  }: { type?: OutpostType, claimed_since?: number | null } = {}): OutpostEntity {
    const outpost = OutpostEntity.create({
      id,
      player_id,
      cell_id: this.cellAt(coordinates).id,
      type,
      claimed_since,
    })
    this.outposts.push(outpost)
    return outpost
  }

  ally(alliance_id: string, player_ids: string[]): void {
    this.alliances.set(alliance_id, player_ids)
  }

  ownerAt(coordinates: Coordinates): string | null {
    return this.territory.get(key(coordinates))?.player_id ?? null
  }

  rowAt(coordinates: Coordinates): TerritoryCell | undefined {
    return this.territory.get(key(coordinates))
  }

  /** The table sorted, for comparisons. */
  snapshot(): TerritoryCell[] {
    return [ ...this.territory.values() ].sort((left, right) => left.y - right.y || left.x - right.x)
  }

  eventsNamed(name: string): unknown[] {
    return this.events.filter(event => event.name === name).map(event => event.payload)
  }

  jobsNamed(name: string): Record<string, unknown>[] {
    return this.jobs.filter(job => job.name === name).map(job => job.args)
  }

  private cellById(cell_id: string): CellEntity {
    const cell = [ ...this.cells.values() ].find(candidate => candidate.id === cell_id)
    if (!cell) {
      throw new Error(`no cell ${cell_id}`)
    }
    return cell
  }

  private claimants(): TerritoryClaimant[] {
    return [
      ...this.cities.map(city => ({
        kind: 'city' as const,
        id: city.id,
        player_id: city.player_id,
        seat: this.cellById(city.cell_id).coordinates,
        claimed_since: city.claimed_since,
      })),
      ...this.outposts
        .filter(outpost => outpost.type === OutpostType.PERMANENT && outpost.claimed_since !== null)
        .map(outpost => ({
          kind: 'outpost' as const,
          id: outpost.id,
          player_id: outpost.player_id,
          seat: this.cellById(outpost.cell_id).coordinates,
          claimed_since: outpost.claimed_since as number,
        })),
    ]
  }

  private withSeat(row: TerritoryCell): TerritoryCellWithSeat {
    const claimant = this.claimants().find(entry => entry.kind === row.location_kind && entry.id === row.location_id)
    return {
      ...row,
      seat: claimant?.seat ?? {
        x: row.x,
        y: row.y,
      },
    }
  }

  private membership(player_id: string): { alliance_id: string } | null {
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

  private buildRepository(): Repository {
    const count = (player_id: string) => [ ...this.territory.values() ].filter(row => row.player_id === player_id).length
    return {
      cell: {
        getById: vi.fn(async (cell_id: string) => this.cellById(cell_id)),
        getCell: vi.fn(async ({ coordinates }: { coordinates: Coordinates }) => this.cellAt(coordinates)),
      },
      player: {
        get: vi.fn(async (player_id: string) => this.players.get(player_id)),
        listByIds: vi.fn(async (ids: string[]) => ids.map(player_id => this.players.get(player_id)).filter(Boolean)),
      },
      alliance: {
        findMembership: vi.fn(async (player_id: string) => this.membership(player_id)),
        listTagsByPlayerIds: vi.fn(async (ids: string[]) => ids
          .filter(player_id => this.tags.has(player_id))
          .map(player_id => ({
            player_id,
            tag: this.tags.get(player_id),
            alliance_id: this.membership(player_id)?.alliance_id ?? 'alliance',
          }))),
      },
      technology: {
        list: vi.fn(async ({ player_id }: { player_id: string }) => [
          {
            code: TechnologyCode.DETECTION,
            level: this.detection.get(player_id) ?? 0,
          },
        ]),
      },
      city: {
        list: vi.fn(async ({ player_id }: { player_id: string }) => this.cities.filter(city => city.player_id === player_id)),
        searchByCell: vi.fn(async ({ cell_id }: { cell_id: string }) => this.cities.find(city => city.cell_id === cell_id) ?? null),
      },
      outpost: {
        getById: vi.fn(async (outpost_id: string) => {
          const outpost = this.outposts.find(entry => entry.id === outpost_id)
          if (!outpost) {
            throw new Error('outpost:not-found')
          }
          return outpost
        }),
        updateOne: vi.fn(async (outpost: OutpostEntity) => {
          this.outposts = this.outposts.map(entry => entry.id === outpost.id ? outpost : entry)
        }),
        delete: vi.fn(async (outpost_id: string) => {
          this.outposts = this.outposts.filter(entry => entry.id !== outpost_id)
        }),
        searchByCell: vi.fn(async ({ cell_id }: { cell_id: string }) => this.outposts.find(outpost => outpost.cell_id === cell_id) ?? null),
      },
      troop: {
        listInCell: vi.fn(async ({
          cell_id, player_id,
        }: { cell_id: string, player_id: string }) => this.troops
          .filter(troop => troop.cell_id === cell_id && troop.player_id === player_id)),
        listByMovement: vi.fn(async ({ movement_id }: { movement_id: string }) => this.troops.filter(troop => troop.movement_id === movement_id)),
      },
      movement: {
        getById: vi.fn(async (movement_id: string) => {
          const movement = this.movements.get(movement_id)
          if (!movement) {
            throw new Error(TroopError.MOVEMENT_NOT_FOUND)
          }
          return movement
        }),
        listInFlight: vi.fn(async ({ at }: { at: number }) => [ ...this.movements.values() ]
          .filter(movement => movement.arrive_at !== null && movement.arrive_at > at)),
      },
      field_post: {
        listAt: vi.fn(async (cells: Coordinates[]) => {
          const wanted = new Set(cells.map(key))
          return this.posts.filter(post => wanted.has(key(post.coordinates)))
        }),
      },
      report: {
        create: vi.fn(async (report: ReportEntity) => {
          this.reports.push(report)
        }),
      },
      player_counter: {
        listByPlayer: vi.fn(async ({ player_id }: { player_id: string }) => ({ ...this.counters.get(player_id) })),
      },
      territory: {
        lock: vi.fn(async () => {
          this.calls.push('lock')
        }),
        listClaimants: vi.fn(async (bounds: Bounds) => {
          this.calls.push('listClaimants')
          return this.claimants().filter(claimant => inBounds(claimant.seat, bounds))
        }),
        listAllClaimants: vi.fn(async () => this.claimants()),
        listCellsInBounds: vi.fn(async (bounds: Bounds) => [ ...this.territory.values() ]
          .filter(row => inBounds(row, bounds))
          .map(row => this.withSeat(row))),
        listCellsAt: vi.fn(async (cells: Coordinates[]) => {
          const seen = new Set<string>()
          const rows: TerritoryCellWithSeat[] = []
          for (const cell of cells) {
            const row = this.territory.get(key(cell))
            if (row && !seen.has(key(cell))) {
              seen.add(key(cell))
              rows.push(this.withSeat(row))
            }
          }
          return rows
        }),
        replaceCells: vi.fn(async ({
          cells, rows,
        }: { cells: Coordinates[], rows: TerritoryCell[] }) => {
          this.calls.push('replaceCells')
          for (const cell of cells) {
            this.territory.delete(key(cell))
          }
          for (const row of rows) {
            this.territory.set(key(row), { ...row })
          }
        }),
        replaceAll: vi.fn(async (rows: TerritoryCell[]) => {
          this.territory = new Map(rows.map(row => [
            key(row),
            { ...row },
          ]))
        }),
        reassignLocation: vi.fn(async ({
          location_kind, location_id, player_id,
        }: { location_kind: TerritoryCell['location_kind'], location_id: string, player_id: string }) => {
          let moved = 0
          for (const row of this.territory.values()) {
            if (row.location_kind === location_kind && row.location_id === location_id) {
              row.player_id = player_id
              moved++
            }
          }
          return moved
        }),
        countByPlayer: vi.fn(async (player_id: string) => count(player_id)),
        countByPlayers: vi.fn(async (player_ids: string[]) => new Map(player_ids.map(player_id => [
          player_id,
          count(player_id),
        ]))),
        isBuilt: vi.fn(async () => this.built),
        markBuilt: vi.fn(async () => {
          this.built = true
        }),
        savePassageReport: vi.fn(async ({
          report_id, mover_player_id, metadata,
        }: { report_id: string, mover_player_id: string, metadata: ReportTerritoryPassageMetadata }) => {
          const report = this.reports.find(entry => entry.id === report_id)
          this.passage_reports.set(report_id, {
            report_id,
            player_id: report?.player_id ?? '',
            was_read: false,
            recorded_at: report?.recorded_at ?? 0,
            mover_player_id,
            metadata,
          })
        }),
        findGroupablePassageReport: vi.fn(async ({
          player_id, mover_player_id, since,
        }: { player_id: string, mover_player_id: string, since: number }) => [ ...this.passage_reports.values() ]
          .filter(entry => entry.player_id === player_id && entry.mover_player_id === mover_player_id
            && !entry.was_read && entry.recorded_at >= since)
          .sort((left, right) => right.recorded_at - left.recorded_at)[0] ?? null),
        updatePassageReport: vi.fn(async ({
          report_id, metadata,
        }: { report_id: string, metadata: ReportTerritoryPassageMetadata }) => {
          const entry = this.passage_reports.get(report_id)
          if (entry) {
            entry.metadata = metadata
          }
        }),
        getPassageReport: vi.fn(async (report_id: string) => this.passage_reports.get(report_id) ?? null),
        hasPassageAlert: vi.fn(async ({
          player_id, movement_id,
        }: { player_id: string, movement_id: string }) => [ ...this.passage_reports.values() ]
          .some(entry => entry.player_id === player_id && entry.metadata.passages.some(passage => passage.movement_id === movement_id))),
        saveRebaseReason: vi.fn(async ({
          report_id, reason, claimant_player_id,
        }: { report_id: string, reason: RebaseReason, claimant_player_id: string | null }) => {
          this.rebase_reasons.set(report_id, {
            reason,
            claimant_player_id,
          })
        }),
        getRebaseReason: vi.fn(async (report_id: string) => this.rebase_reasons.get(report_id) ?? null),
        savePostReport: vi.fn(async ({
          report_id, post_owner_player_id, metadata,
        }: { report_id: string, post_owner_player_id: string, metadata: ReportTerritoryPostMetadata }) => {
          const report = this.reports.find(entry => entry.id === report_id)
          this.post_reports.set(report_id, {
            report_id,
            player_id: report?.player_id ?? '',
            was_read: false,
            recorded_at: report?.recorded_at ?? 0,
            post_owner_player_id,
            metadata,
          })
        }),
        findGroupablePostReport: vi.fn(async ({
          player_id, post_owner_player_id, since,
        }: { player_id: string, post_owner_player_id: string, since: number }) => [ ...this.post_reports.values() ]
          .filter(entry => entry.player_id === player_id && entry.post_owner_player_id === post_owner_player_id
            && !entry.was_read && entry.recorded_at >= since)
          .sort((left, right) => right.recorded_at - left.recorded_at)[0] ?? null),
        updatePostReport: vi.fn(async ({
          report_id, metadata,
        }: { report_id: string, metadata: ReportTerritoryPostMetadata }) => {
          const entry = this.post_reports.get(report_id)
          if (entry) {
            entry.metadata = metadata
          }
        }),
      },
    } as unknown as Repository
  }
}
