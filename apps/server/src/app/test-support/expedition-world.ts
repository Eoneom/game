import { vi } from 'vitest'
import { Factory } from '#adapter/factory'
import type { JobQueue } from '#app/port/job-queue'
import type { RandomSource } from '#app/port/random'
import type { Repository } from '#app/port/repository/generic'
import { AppService } from '#app/service'
import { WorldCellCache } from '#app/query/world/world-cells'
import { testWreckageRepositories } from '#app/test-support/wreckage'
import type { ReportEntity } from '#core/communication/report/entity'
import type { SiteEventRecord } from '#core/expedition/record'
import type { ReportExpeditionMetadata } from '#core/expedition/report'
import { FactionCode } from '#core/faction/constant/code'
import type {
  ChainProgressRecord,
  JournalFragmentRecord,
  WorldJournalEntryRecord,
} from '#core/journal/type'
import type { RelicCopyRecord } from '#core/relic/type'
import type { Site } from '#core/site/type'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopEntity } from '#core/troop/entity'
import { MovementEntity } from '#core/troop/movement/entity'
import { CellEntity } from '#core/world/cell/entity'
import { Terrain } from '#core/world/value/terrain'
import type { Coordinates } from '#core/world/value/coordinates'
import { ExplorationEntity } from '#core/world/exploration/entity'
import { id } from '#shared/identification'

const SIZE = 30

/** Deterministic `RandomSource`: `next()` returns the queued values (then 0.5), `seed()` a fixed seed. */
export const fixedRandom = ({
  next = [],
  seed = 42,
}: { next?: number[], seed?: number } = {}): RandomSource => {
  const queue = [ ...next ]
  const pull = () => (queue.length > 0 ? queue.shift() as number : 0.5)
  return {
    next: pull,
    int: (min, max) => min + Math.floor(pull() * (max - min + 1)),
    seed: () => seed,
  }
}

/**
 * In-memory world for exploration command tests (slice 049): a 30 × 30 grid of ruins, one human player with an
 * explore movement, sites, site events, the Journal and reports. Installs itself through `Factory` / `AppService` spies.
 */
export class ExpeditionWorld {
  /** Story quest codes started (slice 051 §7). */
  readonly story_quests: string[] = []
  readonly player_id = id()
  faction_code = FactionCode.THE_CONFEDERATION
  system_controlled = false
  readonly cells: CellEntity[] = []
  readonly sites = new Map<string, Site>()
  readonly visits = new Set<string>()
  readonly site_events = new Map<string, SiteEventRecord>()
  readonly fragments: JournalFragmentRecord[] = []
  readonly chains: ChainProgressRecord[] = []
  /** Unlocked « Chroniques du monde » entries (shared). */
  readonly world_entries: WorldJournalEntryRecord[] = []
  /** Relic copies of the player (slice 050). */
  readonly relic_copies: RelicCopyRecord[] = []
  /** When the Journal opening page was shown (slice 059). */
  journal_opened_at: number | null = null
  readonly movements = new Map<string, MovementEntity>()
  readonly troops = new Map<string, TroopEntity>()
  readonly reports: { report: ReportEntity, metadata: ReportExpeditionMetadata | null }[] = []
  readonly scheduled: { queue: string, args: unknown }[] = []
  exploration: ExplorationEntity
  readonly repository: Repository

  constructor() {
    for (let y = 1; y <= SIZE; y += 1) {
      for (let x = 1; x <= SIZE; x += 1) {
        this.cells.push(CellEntity.create({
          id: id(),
          coordinates: {
            x,
            y,
          },
          terrain: x <= 3 ? Terrain.FOREST : Terrain.RUINS,
          resource_coefficient: {
            plastic: 1,
            mushroom: 1,
            plasma: 0,
            water: 0,
          },
          solar_coefficient: 1,
        }))
      }
    }
    this.exploration = ExplorationEntity.create({
      id: id(),
      player_id: this.player_id,
      cell_ids: [],
    })
    this.repository = this.buildRepository()
  }

  cellAt({
    x, y 
  }: Coordinates): CellEntity {
    return this.cells[(y - 1) * SIZE + (x - 1)]
  }

  addSite(partial: Partial<Site> & { coordinates: Coordinates }): Site {
    const site: Site = {
      id: id(),
      kind: 'public',
      type: 'bunker',
      cell_id: this.cellAt(partial.coordinates).id,
      tier: 1,
      visits_left: 4,
      owner_player_id: null,
      chain_id: null,
      chain_step: null,
      relic_code: null,
      world_event_id: null,
      spawned_at: 0,
      expires_at: null,
      depleted_at: null,
      ...partial,
    }
    this.sites.set(site.id, site)
    return site
  }

  /** An `explore` movement from (10, 10) to `destination` with these troops. */
  addExplore({
    destination,
    troops,
    site_id = null,
    site_stance = null,
  }: {
    destination: Coordinates
    troops: { code: TroopCode, count: number }[]
    site_id?: string | null
    site_stance?: MovementEntity['site_stance']
  }): MovementEntity {
    const movement = MovementEntity.create({
      id: id(),
      player_id: this.player_id,
      action: MovementAction.EXPLORE,
      origin: {
        x: 10,
        y: 10,
      },
      destination,
      site_id,
      site_stance,
      started_at: 0,
    })
    this.movements.set(movement.id, movement)
    for (const troop of troops) {
      const entity = TroopEntity.create({
        id: id(),
        code: troop.code,
        player_id: this.player_id,
        cell_id: null,
        count: troop.count,
        movement_id: movement.id,
      })
      this.troops.set(entity.id, entity)
    }
    return movement
  }

  troopsOn(movement_id: string): TroopEntity[] {
    return [ ...this.troops.values() ].filter(troop => troop.movement_id === movement_id)
  }

  returnTrips(): MovementEntity[] {
    return [ ...this.movements.values() ].filter(movement => movement.action === MovementAction.BASE)
  }

  /** Spies `Factory` and `AppService` onto this this. */
  install({ random = fixedRandom() }: { random?: RandomSource } = {}): void {
    (WorldCellCache as unknown as { pending: unknown }).pending = null
    vi.spyOn(Factory, 'getRepository').mockReturnValue(this.repository)
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      scheduleTroopMovementFinish: vi.fn(async (args: unknown) => {
        this.scheduled.push({
          queue: 'troop.movement.finish',
          args,
        })
        return 'job'
      }),
      scheduleSiteEventExpire: vi.fn(async (args: unknown) => {
        this.scheduled.push({
          queue: 'expedition.event-expire',
          args,
        })
        return 'job'
      }),
    } as unknown as JobQueue)
    Factory.setRandomSource(random)
    vi.spyOn(AppService, 'getTacticalPropulsionLevel').mockResolvedValue(0)
    vi.spyOn(AppService, 'getLogisticsModifier').mockResolvedValue({
      transport_capacity: 1,
      non_combat_speed: 1,
    })
    vi.spyOn(AppService, 'getCombatModifiers').mockResolvedValue({
      attack: 1,
      life: 1,
    } as never)
    vi.spyOn(AppService, 'getExploredCellIds').mockImplementation(async ({ coordinates }) => [ this.cellAt(coordinates).id ])
  }

  private buildRepository(): Repository {
    const wreck = testWreckageRepositories()
    const findCell = (coordinates: Coordinates) => this.cellAt(coordinates)
    return {
      ...(wreck.repositories as unknown as Pick<Repository, 'cell_wreckage' | 'wreckage_knowledge'>),
      cell: {
        getCell: vi.fn(async ({ coordinates }: { coordinates: Coordinates }) => findCell(coordinates)),
        getById: vi.fn(async (cell_id: string) => this.cells.find(cell => cell.id === cell_id)),
        getByBounds: vi.fn(async () => this.cells),
      },
      player: {
        get: vi.fn(async (player_id: string) => ({
          id: player_id,
          name: 'Explorateur',
          faction_code: this.faction_code,
          system_controlled: this.system_controlled,
        })),
        listByIds: vi.fn(async (ids: string[]) => ids.map(player_id => ({
          id: player_id,
          system_controlled: this.system_controlled,
        }))),
        getJournalOpenedAt: vi.fn(async () => this.journal_opened_at),
        markJournalOpened: vi.fn(async ({ at }: { at: number }) => {
          this.journal_opened_at ??= at
        }),
      },
      relic: { listByPlayer: vi.fn(async () => [ ...this.relic_copies ]) },
      city: {
        listAll: vi.fn(async () => []),
        list: vi.fn(async () => []),
      },
      outpost: { listInBounds: vi.fn(async () => []) },
      exploration: {
        get: vi.fn(async () => this.exploration),
        updateOne: vi.fn(async (entity: ExplorationEntity) => {
          this.exploration = entity
        }),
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
        updateOne: vi.fn(async (movement: MovementEntity) => {
          this.movements.set(movement.id, movement)
        }),
        delete: vi.fn(async (movement_id: string) => {
          this.movements.delete(movement_id)
        }),
        list: vi.fn(async () => [ ...this.movements.values() ]),
      },
      troop: {
        listByMovement: vi.fn(async ({ movement_id }: { movement_id: string }) => this.troopsOn(movement_id)),
        updateOne: vi.fn(async (troop: TroopEntity) => {
          this.troops.set(troop.id, troop)
        }),
        create: vi.fn(async (troop: TroopEntity) => {
          this.troops.set(troop.id, troop)
          return troop.id
        }),
        delete: vi.fn(async (troop_id: string) => {
          this.troops.delete(troop_id)
        }),
      },
      report: {
        create: vi.fn(async (report: ReportEntity) => {
          this.reports.push({
            report,
            metadata: null,
          })
          return report.id
        }),
        createExpeditionReport: vi.fn(async ({
          report,
          metadata,
        }: { report: ReportEntity, metadata: ReportExpeditionMetadata }) => {
          this.reports.push({
            report,
            metadata,
          })
        }),
      },
      site: {
        create: vi.fn(async (site: Site) => {
          this.sites.set(site.id, { ...site })
        }),
        getById: vi.fn(async (site_id: string) => this.sites.get(site_id) ?? null),
        getForUpdate: vi.fn(async (site_id: string) => this.sites.get(site_id) ?? null),
        listAll: vi.fn(async () => [ ...this.sites.values() ]),
        listActivePublic: vi.fn(async () => [ ...this.sites.values() ].filter(site => site.kind === 'public' && site.depleted_at === null)),
        listVisible: vi.fn(async () => [ ...this.sites.values() ]),
        listOnCell: vi.fn(async ({ cell_id }: { cell_id: string }) => [ ...this.sites.values() ].filter(site => site.cell_id === cell_id)),
        update: vi.fn(async (site: Site) => {
          this.sites.set(site.id, { ...site })
        }),
        delete: vi.fn(async (site_id: string) => {
          this.sites.delete(site_id)
        }),
        deleteStalePublic: vi.fn(async () => 0),
        findPrivate: vi.fn(async ({
          player_id,
          chain_id,
        }: { player_id: string, chain_id: string }) => [ ...this.sites.values() ]
          .find(site => site.owner_player_id === player_id && site.chain_id === chain_id && site.kind !== 'public') ?? null),
        hasVisited: vi.fn(async ({
          site_id,
          player_id,
        }: { site_id: string, player_id: string }) => this.visits.has(`${site_id}:${player_id}`)),
        addVisit: vi.fn(async ({
          site_id,
          player_id,
        }: { site_id: string, player_id: string }) => {
          this.visits.add(`${site_id}:${player_id}`)
        }),
        listVisitedSiteIds: vi.fn(async () => []),
        hasVisitedType: vi.fn(async () => false),
      },
      site_event: {
        create: vi.fn(async (record: SiteEventRecord) => {
          this.site_events.set(record.id, { ...record })
        }),
        getById: vi.fn(async (event_id: string) => this.site_events.get(event_id) ?? null),
        getForUpdate: vi.fn(async (event_id: string) => this.site_events.get(event_id) ?? null),
        update: vi.fn(async (record: SiteEventRecord) => {
          this.site_events.set(record.id, { ...record })
        }),
        listPendingByPlayer: vi.fn(async () => [ ...this.site_events.values() ].filter(record => record.status === 'pending')),
        listPendingBySite: vi.fn(async ({ site_id }: { site_id: string }) => [ ...this.site_events.values() ]
          .filter(record => record.status === 'pending' && record.site_id === site_id)),
        listRecentEventIds: vi.fn(async () => []),
        hasResolvedChainStep: vi.fn(async () => false),
        countPending: vi.fn(async () => 0),
      },
      journal: {
        listFragments: vi.fn(async () => [ ...this.fragments ]),
        getFragment: vi.fn(async ({ fragment_id }: { fragment_id: string }) => this.fragments.find(fragment => fragment.fragment_id === fragment_id) ?? null),
        addFragment: vi.fn(async (record: JournalFragmentRecord) => {
          if (this.fragments.some(fragment => fragment.fragment_id === record.fragment_id)) {
            return false
          }
          this.fragments.push(record)
          return true
        }),
        markRead: vi.fn(async ({
          fragment_id,
          at,
        }: { fragment_id: string, at: number }) => {
          const fragment = this.fragments.find(candidate => candidate.fragment_id === fragment_id)
          if (fragment && fragment.read_at === null) {
            fragment.read_at = at
          }
        }),
        listChainProgress: vi.fn(async () => [ ...this.chains ]),
        saveChainProgress: vi.fn(async (record: ChainProgressRecord) => {
          const index = this.chains.findIndex(row => row.chain_id === record.chain_id)
          if (index >= 0) {
            this.chains[index] = record
          } else {
            this.chains.push(record)
          }
        }),
        listWorldEntries: vi.fn(async () => [ ...this.world_entries ]),
        unlockWorldEntry: vi.fn(async (record: WorldJournalEntryRecord) => {
          if (!this.world_entries.some(entry => entry.entry_code === record.entry_code)) {
            this.world_entries.push(record)
          }
        }),
      },
      // Story quests started by chain starts and lore arcs (slice 051 §7).
      player_objective: {
        create: vi.fn(async (row: { code: string }) => {
          this.story_quests.push(row.code)
          return row.code
        }),
        listByPlayer: vi.fn(async () => []),
      },
    } as unknown as Repository
  }
}
