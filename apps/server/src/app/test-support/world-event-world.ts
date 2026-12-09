import { vi } from 'vitest'
import { WorldCellCache } from '#app/query/world/world-cells'
import { Factory } from '#app/factory'
import type { JobQueue } from '#app/port/job-queue'
import type { Repository } from '#app/port/repository/generic'
import type {
  HumanSettlement,
  NewWorldEvent,
  ParticipantDelta,
} from '#app/port/repository/world-event'
import { testWreckageRepositories } from '#app/test-support/wreckage'
import type { ChatMessageEntity } from '#core/communication/chat/entity'
import type { ReportEntity } from '#core/communication/report/entity'
import { FactionCode } from '#core/faction/constant/code'
import { PlayerEntity } from '#core/player/entity'
import type { MovementEntity } from '#core/troop/movement/entity'
import type { TroopEntity } from '#core/troop/entity'
import { CellEntity } from '#core/world/cell/entity'
import { Terrain } from '#core/world/value/terrain'
import type { Coordinates } from '#core/world/value/coordinates'
import type { WorldEventStatus } from '#core/world-event/constant/code'
import type {
  WorldEventClearingRecord,
  ReportCaravanMetadata,
  ReportWorldEventMetadata,
  WorldEventParticipantRecord,
  WorldEventRecord,
} from '#core/world-event/type'
import { id } from '#shared/identification'

const SIZE = 30

/**
 * In-memory world for world event command tests (slice 053): a 30 × 30 grid, players and settlements, the
 * `world_event` rows and participants, chat announcements, reports, journal unlocks, wreckage storage, movements and
 * troops, and the scheduled jobs. Installs itself through `Factory`.
 */
export class WorldEventWorld {
  readonly cells: CellEntity[] = []
  readonly players: PlayerEntity[] = []
  readonly settlements: HumanSettlement[] = []
  readonly events = new Map<string, WorldEventRecord>()
  readonly participants = new Map<string, WorldEventParticipantRecord>()
  readonly chat: ChatMessageEntity[] = []
  readonly reports: { report: ReportEntity, metadata: ReportWorldEventMetadata | ReportCaravanMetadata }[] = []
  readonly unlocked: string[] = []
  readonly movements = new Map<string, MovementEntity>()
  readonly troops = new Map<string, TroopEntity>()
  readonly jobs: { queue: string, args: Record<string, unknown> }[] = []
  readonly cancelled_jobs: string[] = []
  counters: Record<string, number> = {}
  trade_prices: number[] = []
  settings: { anchor_at: number, scheduler_enabled: boolean, code_anchors: Partial<Record<string, number>> } = {
    anchor_at: 0,
    scheduler_enabled: true,
    code_anchors: {},
  }
  /** Slice 076: the Trouées, and the active human players (every human one unless set). */
  readonly clearings: WorldEventClearingRecord[] = []
  active_player_ids: string[] | null = null
  /** Building rows (the Coupole antiradiations of slice 076). */
  readonly buildings: { city_id: string, code: string, level: number }[] = []
  readonly wreckage = testWreckageRepositories()
  readonly repository: Repository

  constructor() {
    for (let y = 1; y <= SIZE; y += 1) {
      for (let x = 1; x <= SIZE; x += 1) {
        this.cells.push(CellEntity.create({
          id: `cell-${x}-${y}`,
          coordinates: {
            x,
            y,
          },
          terrain: Terrain.RUINS,
          resource_coefficient: {
            plastic: 1,
            mushroom: 1,
            plasma: 1,
            water: 1,
          },
          solar_coefficient: 1,
        }))
      }
    }
    this.repository = this.buildRepository()
  }

  cellAt({
    x,
    y,
  }: Coordinates): CellEntity {
    return this.cells[(y - 1) * SIZE + (x - 1)]
  }

  addPlayer({
    name = 'Joueur',
    faction_code = FactionCode.THE_CONFEDERATION,
    system_controlled = false,
  }: { name?: string, faction_code?: FactionCode, system_controlled?: boolean } = {}): PlayerEntity {
    const player = PlayerEntity.create({
      id: id(),
      name,
      faction_code,
      system_controlled,
    })
    this.players.push(player)
    return player
  }

  addCity({
    player_id,
    at,
    name = 'Aube',
  }: { player_id: string, at: Coordinates, name?: string }): HumanSettlement {
    const settlement: HumanSettlement = {
      kind: 'city',
      id: id(),
      player_id,
      name,
      cell_id: this.cellAt(at).id,
      coordinates: at,
    }
    this.settlements.push(settlement)
    return settlement
  }

  install(): this {
    vi.spyOn(Factory, 'getRepository').mockReturnValue(this.repository)
    WorldCellCache.reset()
    const record = (queue: string) => vi.fn(async (args: Record<string, unknown>) => {
      this.jobs.push({
        queue,
        args,
      })
      return id()
    })
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      scheduleWorldEventTransition: record('transition'),
      scheduleHordeWave: record('wave'),
      scheduleWorldEventTick: record('tick'),
      scheduleTroopMovementFinish: record('movement-finish'),
      cancelTroopMovementFinish: vi.fn(async ({ movement_id }: { movement_id: string }) => {
        this.cancelled_jobs.push(movement_id)
      }),
    } as unknown as JobQueue)
    return this
  }

  private buildRepository(): Repository {
    const events = this.events
    const pending = (statuses: WorldEventStatus[]) => [ ...events.values() ].filter(event => statuses.includes(event.status)).sort((a, b) => a.starts_at - b.starts_at)
    const insert = (record: NewWorldEvent): string => {
      const event_id = record.id ?? id()
      events.set(event_id, {
        ...record,
        id: event_id,
        created_at: 0,
      })
      return event_id
    }
    const settled = () => new Set(this.settlements.map(settlement => settlement.cell_id))
    return {
      world_event: {
        create: vi.fn(async (record: NewWorldEvent) => insert(record)),
        createStory: vi.fn(async (record: NewWorldEvent) => [ ...events.values() ].some(event => event.kind === 'story' && event.code === record.code) ? null : insert(record)),
        getById: vi.fn(async (event_id: string) => {
          const event = events.get(event_id)
          return event ? { ...event } : null
        }),
        getForUpdate: vi.fn(async (event_id: string) => {
          const event = events.get(event_id)
          return event ? { ...event } : null
        }),
        transition: vi.fn(async ({
          id: event_id,
          from,
          to,
          finished_at,
        }: { id: string, from: WorldEventStatus[], to: WorldEventStatus, finished_at?: number | null }) => {
          const event = events.get(event_id)
          if (!event || !from.includes(event.status)) {
            return false
          }
          events.set(event_id, {
            ...event,
            status: to,
            ...(finished_at !== undefined ? { finished_at } : {}),
          })
          return true
        }),
        update: vi.fn(async (record: WorldEventRecord) => {
          events.set(record.id, { ...record })
        }),
        listByStatuses: vi.fn(async (statuses: WorldEventStatus[]) => pending(statuses)),
        listRecentFinished: vi.fn(async () => pending([ 'finished' ])),
        listDue: vi.fn(async (at: number) => [ ...events.values() ].filter(event => (event.status === 'scheduled' && event.announce_at <= at)
          || ((event.status === 'scheduled' || event.status === 'announced') && event.starts_at <= at)
          || (event.status === 'active' && event.ends_at <= at))),
        lastStartsAt: vi.fn(async () => {
          const last: Record<string, number> = {}
          for (const event of events.values()) {
            if (event.status !== 'cancelled') {
              last[event.code] = Math.max(last[event.code] ?? 0, event.starts_at)
            }
          }
          return last
        }),
        listStoryCodes: vi.fn(async () => [ ...events.values() ].filter(event => event.kind === 'story').map(event => event.code)),
        lastFinishedAt: vi.fn(async () => Object.fromEntries([ ...events.values() ].filter(event => event.finished_at !== null && event.status === 'finished').map(event => [
          event.code,
          event.finished_at,
        ]))),
        listRecentRegions: vi.fn(async () => []),
        listFinishedSince: vi.fn(async ({
          codes,
          since,
        }: { codes: string[], since: number }) => [ ...events.values() ].filter(event => event.status === 'finished' && codes.includes(event.code) && event.ends_at >= since)),
        getSettings: vi.fn(async () => ({
          ...this.settings,
          code_anchors: { ...this.settings.code_anchors },
        })),
        createClearing: vi.fn(async (record: Omit<WorldEventClearingRecord, 'created_at' | 'end_notified_at' | 'refunded_at'>) => {
          if (this.clearings.some(clearing => clearing.world_event_id === record.world_event_id && clearing.target_kind === record.target_kind && clearing.target_id === record.target_id)) {
            throw new Error('duplicate key value violates unique constraint')
          }
          this.clearings.push({
            ...record,
            end_notified_at: null,
            refunded_at: null,
            created_at: record.starts_at,
          })
        }),
        listClearings: vi.fn(async (ids: string[]) => this.clearings.filter(clearing => ids.includes(clearing.world_event_id)).map(clearing => ({ ...clearing }))),
        listClearingsToClose: vi.fn(async (at: number) => this.clearings.filter(clearing => clearing.end_notified_at === null && clearing.refunded_at === null && clearing.ends_at <= at).map(clearing => ({ ...clearing }))),
        markClearingsNotified: vi.fn(async ({
          ids,
          at,
        }: { ids: string[], at: number }) => {
          for (const clearing of this.clearings.filter(candidate => ids.includes(candidate.id))) {
            clearing.end_notified_at = at
          }
        }),
        markClearingsRefunded: vi.fn(async ({
          ids,
          at,
        }: { ids: string[], at: number }) => {
          for (const clearing of this.clearings.filter(candidate => ids.includes(candidate.id))) {
            clearing.refunded_at = at
            clearing.end_notified_at = at
          }
        }),
        setSchedulerEnabled: vi.fn(async (enabled: boolean) => {
          this.settings.scheduler_enabled = enabled
        }),
        addToParticipant: vi.fn(async ({
          world_event_id,
          player_id,
          delta,
        }: { world_event_id: string, player_id: string, delta: ParticipantDelta }) => {
          const key = `${world_event_id}:${player_id}`
          const before = this.participants.get(key)
          this.participants.set(key, {
            world_event_id,
            player_id,
            score: (before?.score ?? 0) + (delta.score ?? 0),
            horde_value_destroyed: (before?.horde_value_destroyed ?? 0) + (delta.horde_value_destroyed ?? 0),
            waves_held: (before?.waves_held ?? 0) + (delta.waves_held ?? 0),
            waves_lost: (before?.waves_lost ?? 0) + (delta.waves_lost ?? 0),
            lots_sold: (before?.lots_sold ?? 0) + (delta.lots_sold ?? 0),
            rewarded_at: null,
          })
          return { created: !before }
        }),
        getParticipant: vi.fn(async ({
          world_event_id,
          player_id,
        }: { world_event_id: string, player_id: string }) => this.participants.get(`${world_event_id}:${player_id}`) ?? null),
        listParticipants: vi.fn(async (world_event_id: string) => [ ...this.participants.values() ]
          .filter(participant => participant.world_event_id === world_event_id)
          .sort((a, b) => b.score - a.score)),
        countParticipants: vi.fn(async () => ({})),
        markRewarded: vi.fn(async () => undefined),
        listHumanSettlements: vi.fn(async () => this.settlements.filter(settlement => !this.players.find(player => player.id === settlement.player_id)?.system_controlled)),
        listActiveHumanIds: vi.fn(async () => this.active_player_ids ?? this.players.filter(player => !player.system_controlled).map(player => player.id)),
        listHumanPlayerIds: vi.fn(async () => this.players.filter(player => !player.system_controlled).map(player => player.id)),
        sumCounter: vi.fn(async (counter: string) => this.counters[counter] ?? 0),
        listTradePrices: vi.fn(async () => [ ...this.trade_prices ]),
        listCellsForPlacement: vi.fn(async () => {
          const taken = settled()
          return this.cells.map(cell => ({
            id: cell.id,
            coordinates: cell.coordinates,
            terrain: cell.terrain,
            settled: taken.has(cell.id),
          }))
        }),
        listMovementIds: vi.fn(async (world_event_id: string) => [ ...this.movements.values() ].filter(movement => movement.world_event_id === world_event_id).map(movement => movement.id)),
        countMovements: vi.fn(async () => ({})),
        listHordeBattleReports: vi.fn(async () => []),
      },
      chat_message: {
        create: vi.fn(async (entity: ChatMessageEntity) => {
          this.chat.push(entity)
          return entity.id
        }),
      },
      report: {
        createWorldEventReport: vi.fn(async ({
          report,
          metadata,
        }: { report: ReportEntity, metadata: ReportWorldEventMetadata }) => {
          this.reports.push({
            report,
            metadata,
          })
        }),
        createCaravanReport: vi.fn(async ({
          report,
          metadata,
        }: { report: ReportEntity, metadata: ReportCaravanMetadata }) => {
          this.reports.push({
            report,
            metadata,
          })
        }),
      },
      journal: {
        unlockWorldEntry: vi.fn(async ({ entry_code }: { entry_code: string }) => {
          this.unlocked.push(entry_code)
        }),
      },
      player: {
        get: vi.fn(async (player_id: string) => {
          const player = this.players.find(candidate => candidate.id === player_id)
          if (!player) {
            throw new Error('player:not-found')
          }
          return player
        }),
        listSystemControlled: vi.fn(async () => this.players.filter(player => player.system_controlled)),
        listByIds: vi.fn(async (ids: string[]) => this.players.filter(player => ids.includes(player.id))),
      },
      building: { listByCityIds: vi.fn(async (city_ids: string[]) => this.buildings.filter(building => city_ids.includes(building.city_id))) },
      // Base production of the stash (none in these tests).
      city: { list: vi.fn(async () => []) },
      outpost: { list: vi.fn(async () => []) },
      cell: {
        getCell: vi.fn(async ({ coordinates }: { coordinates: Coordinates }) => this.cellAt(coordinates)),
        // The world kept in memory (slice 055): region centres skip water.
        getByBounds: vi.fn(async () => this.cells),
      },
      movement: {
        getById: vi.fn(async (movement_id: string) => {
          const movement = this.movements.get(movement_id)
          if (!movement) {
            throw new Error('troop:movement:not-found')
          }
          return movement
        }),
        create: vi.fn(async (movement: MovementEntity) => {
          this.movements.set(movement.id, movement)
          return movement.id
        }),
        delete: vi.fn(async (movement_id: string) => {
          this.movements.delete(movement_id)
        }),
      },
      troop: {
        listByMovement: vi.fn(async ({ movement_id }: { movement_id: string }) => [ ...this.troops.values() ].filter(troop => troop.movement_id === movement_id)),
        create: vi.fn(async (troop: TroopEntity) => {
          this.troops.set(troop.id, troop)
          return troop.id
        }),
        delete: vi.fn(async (troop_id: string) => {
          this.troops.delete(troop_id)
        }),
      },
      ...this.wreckage.repositories,
    } as unknown as Repository
  }
}
