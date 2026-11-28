import { vi } from 'vitest'
import { Factory } from '#adapter/factory'
import { EngineRelicPort } from '#adapter/relic/port'
import type { JobQueue } from '#app/port/job-queue'
import type { RandomSource } from '#app/port/random'
import type { Repository } from '#app/port/repository/generic'
import type { WorldEventPort } from '#app/port/world-event'
import { AppService } from '#app/service'
import { WorldCellCache } from '#app/query/world/world-cells'
import { fixedRandom } from '#app/test-support/expedition-world'
import { testWreckageRepositories } from '#app/test-support/wreckage'
import { BuildingCode } from '#core/building/constant/code'
import { CityEntity } from '#core/city/entity'
import type { ReportEntity } from '#core/communication/report/entity'
import { FactionCode } from '#core/faction/constant/code'
import type { RelicCode } from '#core/journal/constant/arc'
import type { ChainProgressRecord } from '#core/journal/type'
import type { ReportRelicMetadata } from '#core/relic/report'
import type {
  RelicCopyRecord,
  RelicEffectRecord,
  RelicKnowledgeRecord,
  RelicStudyRecord,
} from '#core/relic/type'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import type { Site } from '#core/site/type'
import { TroopCode } from '#core/troop/constant/code'
import { TroopEntity } from '#core/troop/entity'
import { CellEntity } from '#core/world/cell/entity'
import { CellType } from '#core/world/value/cell-type'
import type { Coordinates } from '#core/world/value/coordinates'
import { ExplorationEntity } from '#core/world/exploration/entity'
import { id } from '#shared/identification'

const SIZE = 30

interface TestPlayer {
  id: string
  name: string
  faction_code: FactionCode
  system_controlled: boolean
}

/**
 * In-memory world for relic command tests (slice 050): a 30 × 30 grid, players, cities with stocks and buildings,
 * the 18 relic copies, effects, studies, knowledge, reports and chain progress. Installs itself through `Factory`.
 */
export class RelicWorld {
  readonly cells: CellEntity[] = []
  readonly players = new Map<string, TestPlayer>()
  readonly cities = new Map<string, CityEntity>()
  readonly stocks = new Map<string, ResourceStockEntity>()
  readonly buildings = new Map<string, number>()
  readonly copies = new Map<string, RelicCopyRecord>()
  readonly effects = new Map<string, RelicEffectRecord>()
  readonly studies = new Map<string, RelicStudyRecord>()
  readonly knowledge: RelicKnowledgeRecord[] = []
  readonly seen = new Set<string>()
  readonly triggers = new Set<string>()
  readonly chains: ChainProgressRecord[] = []
  readonly troops = new Map<string, TroopEntity>()
  readonly sites = new Map<string, Site>()
  readonly reports: { report: ReportEntity, metadata: ReportRelicMetadata }[] = []
  readonly scheduled: { args: Record<string, unknown> }[] = []
  readonly world_events: { code: string, power_id: string }[] = []
  readonly events: { event: string, payload: unknown }[] = []
  exploration = new Map<string, ExplorationEntity>()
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
          type: CellType.RUINS,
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
    x, y
  }: Coordinates): CellEntity {
    return this.cells[(y - 1) * SIZE + (x - 1)]
  }

  addPlayer({
    faction_code = FactionCode.THE_CONFEDERATION,
    system_controlled = false,
    name = 'Joueur',
  }: { faction_code?: FactionCode, system_controlled?: boolean, name?: string } = {}): TestPlayer {
    const player = {
      id: id(),
      name,
      faction_code,
      system_controlled,
    }
    this.players.set(player.id, player)
    return player
  }

  /** A city with a full stock and a Reliquaire of `reliquary` level. */
  addCity({
    player_id,
    at,
    reliquary = 0,
    stock = 200_000,
  }: { player_id: string, at: Coordinates, reliquary?: number, stock?: number }): CityEntity {
    const cell = this.cellAt(at)
    const city = CityEntity.create({
      id: id(),
      player_id,
      name: `Ville ${at.x}-${at.y}`,
      cell_id: cell.id,
    })
    this.cities.set(city.id, city)
    this.stocks.set(cell.id, ResourceStockEntity.create({
      id: id(),
      cell_id: cell.id,
      plastic: stock,
      mushroom: stock,
      plasma: stock,
      water: stock,
      last_plastic_gather: 0,
      last_mushroom_gather: 0,
      last_plasma_gather: 0,
      last_water_gather: 0,
    }))
    this.buildings.set(`${city.id}:${BuildingCode.RELIQUARY}`, reliquary)
    return city
  }

  stockOf(city: CityEntity): ResourceStockEntity {
    return this.stocks.get(city.cell_id) as ResourceStockEntity
  }

  /** Creates the copy rows like `ensureRelicCopies`. */
  seedCopies(): void {
    for (const relic of Factory.getRelicContent().relics) {
      for (let index = 1; index <= 3; index += 1) {
        const copy: RelicCopyRecord = {
          id: id(),
          relic_code: relic.code,
          copy_index: index,
          state: 'unclaimed',
          dormant: relic.starts_dormant,
          player_id: null,
          city_id: null,
          acquired_at: null,
          acquired_via: null,
          cooldowns: {},
          last_transfer_at: null,
          rebuild_finishes_at: null,
          rebuild_cost: null,
          transit_from_city_id: null,
          transit_to_city_id: null,
          transit_arrive_at: null,
        }
        this.copies.set(copy.id, copy)
      }
    }
  }

  /** Gives an unclaimed copy of the relic to the city's owner, held and awake unless `dormant`. */
  hold(relic_code: RelicCode, city: CityEntity, overrides: Partial<RelicCopyRecord> = {}): RelicCopyRecord {
    const copy = [ ...this.copies.values() ].find(candidate => candidate.relic_code === relic_code && candidate.state === 'unclaimed')
    if (!copy) {
      throw new Error('no copy left in the test world')
    }
    const held: RelicCopyRecord = {
      ...copy,
      state: 'held',
      dormant: false,
      player_id: city.player_id,
      city_id: city.id,
      acquired_at: 0,
      acquired_via: 'admin',
      ...overrides,
    }
    this.copies.set(held.id, held)
    return held
  }

  copiesOf(relic_code: RelicCode): RelicCopyRecord[] {
    return [ ...this.copies.values() ].filter(copy => copy.relic_code === relic_code)
  }

  completeChain(player_id: string, chain_id: ChainProgressRecord['chain_id'], step = 6): void {
    this.chains.push({
      player_id,
      chain_id,
      step,
      status: 'completed',
      started_at: 0,
      completed_at: 0,
    })
  }

  addTroops(city: CityEntity, code: TroopCode, count: number): TroopEntity {
    const troop = TroopEntity.create({
      id: id(),
      code,
      player_id: city.player_id,
      cell_id: city.cell_id,
      count,
      movement_id: null,
    })
    this.troops.set(troop.id, troop)
    return troop
  }

  reportsOf(player_id: string): ReportRelicMetadata[] {
    return this.reports.filter(entry => entry.report.player_id === player_id).map(entry => entry.metadata)
  }

  install({ random = fixedRandom() }: { random?: RandomSource } = {}): void {
    (WorldCellCache as unknown as { pending: unknown }).pending = null
    vi.spyOn(Factory, 'getRepository').mockReturnValue(this.repository)
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      scheduleRelicJob: vi.fn(async (args: Record<string, unknown>) => {
        this.scheduled.push({ args })
        return 'job'
      }),
    } as unknown as JobQueue)
    vi.spyOn(Factory, 'getWorldEventPort').mockReturnValue({
      onWreckageEmptied: vi.fn(async () => undefined),
      triggerStory: vi.fn(async ({
        code,
        power_id,
      }: { code: string, power_id: string }) => {
        this.world_events.push({
          code,
          power_id,
        })
        return { fired: false }
      }),
      finish: vi.fn(async () => undefined),
    } as unknown as WorldEventPort)
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({
      emit: (event: string, payload: unknown) => {
        this.events.push({
          event,
          payload,
        })
        return true
      },
    } as never)
    Factory.setRandomSource(random)
    Factory.setRelicPort(new EngineRelicPort())
    vi.spyOn(AppService, 'getCityEarningsBySecond').mockResolvedValue({
      plastic: 1,
      mushroom: 2,
      plasma: 0.5,
      water: 0.1,
    })
    vi.spyOn(AppService, 'getCityWarehousesCapacity').mockResolvedValue({
      plastic: 1_000_000,
      mushroom: 1_000_000,
    })
  }

  private buildRepository(): Repository {
    const wreck = testWreckageRepositories()
    const cityOrThrow = (city_id: string) => {
      const city = this.cities.get(city_id)
      if (!city) {
        throw new Error('city:not-found')
      }
      return city
    }
    const byPlayer = (player_id: string) => [ ...this.copies.values() ].filter(copy => copy.player_id === player_id && copy.state !== 'unclaimed')
    const byCity = (city_id: string) => [ ...this.copies.values() ].filter(copy => copy.city_id === city_id && (copy.state === 'held' || copy.state === 'reserved'))
    return {
      ...(wreck.repositories as unknown as Pick<Repository, 'cell_wreckage' | 'wreckage_knowledge'>),
      cell: {
        getCell: vi.fn(async ({ coordinates }: { coordinates: Coordinates }) => this.cellAt(coordinates)),
        getById: vi.fn(async (cell_id: string) => this.cells.find(cell => cell.id === cell_id)),
        getByBounds: vi.fn(async () => this.cells),
      },
      player: {
        get: vi.fn(async (player_id: string) => {
          const player = this.players.get(player_id)
          if (!player) {
            throw new Error('player:not-found')
          }
          return player
        }),
        listByIds: vi.fn(async (ids: string[]) => ids.map(player_id => this.players.get(player_id)).filter(Boolean)),
      },
      city: {
        get: vi.fn(async (city_id: string) => cityOrThrow(city_id)),
        list: vi.fn(async ({ player_id }: { player_id: string }) => [ ...this.cities.values() ].filter(city => city.player_id === player_id)),
        listAll: vi.fn(async () => [ ...this.cities.values() ]),
        searchByCell: vi.fn(async ({ cell_id }: { cell_id: string }) => [ ...this.cities.values() ].find(city => city.cell_id === cell_id) ?? null),
      },
      outpost: { listInBounds: vi.fn(async () => []) },
      building: {
        getLevel: vi.fn(async ({
          city_id,
          code,
        }: { city_id: string, code: BuildingCode }) => this.buildings.get(`${city_id}:${code}`) ?? 0),
      },
      resource_stock: {
        getByCellId: vi.fn(async ({ cell_id }: { cell_id: string }) => this.stocks.get(cell_id)),
        updateOne: vi.fn(async (stock: ResourceStockEntity) => {
          this.stocks.set(stock.cell_id, stock)
        }),
      },
      troop: {
        listInCell: vi.fn(async ({
          cell_id,
          player_id,
        }: { cell_id: string, player_id: string }) => [ ...this.troops.values() ].filter(troop => troop.cell_id === cell_id && troop.player_id === player_id)),
        updateOne: vi.fn(async (troop: TroopEntity) => {
          this.troops.set(troop.id, troop)
        }),
      },
      exploration: {
        get: vi.fn(async ({ player_id }: { player_id: string }) => this.exploration.get(player_id) ?? ExplorationEntity.create({
          id: id(),
          player_id,
          cell_ids: [],
        })),
        updateOne: vi.fn(async (entity: ExplorationEntity) => {
          this.exploration.set(entity.player_id, entity)
        }),
      },
      journal: { listChainProgress: vi.fn(async ({ player_id }: { player_id: string }) => this.chains.filter(row => row.player_id === player_id)) },
      site: {
        listAll: vi.fn(async () => [ ...this.sites.values() ]),
        create: vi.fn(async (site: Site) => {
          this.sites.set(site.id, site)
        }),
        delete: vi.fn(async (site_id: string) => {
          this.sites.delete(site_id)
        }),
      },
      site_event: { listPendingBySite: vi.fn(async () => []) },
      report: {
        createRelicReport: vi.fn(async ({
          report,
          metadata,
        }: { report: ReportEntity, metadata: ReportRelicMetadata }) => {
          this.reports.push({
            report,
            metadata,
          })
        }),
      },
      relic: {
        listCopies: vi.fn(async () => [ ...this.copies.values() ]),
        listByPlayer: vi.fn(async ({ player_id }: { player_id: string }) => byPlayer(player_id)),
        listByCity: vi.fn(async ({ city_id }: { city_id: string }) => byCity(city_id)),
        getById: vi.fn(async (copy_id: string) => this.copies.get(copy_id) ?? null),
        getForUpdate: vi.fn(async (copy_id: string) => this.copies.get(copy_id) ?? null),
        lockByPlayer: vi.fn(async ({ player_id }: { player_id: string }) => byPlayer(player_id)),
        lockByCity: vi.fn(async ({ city_id }: { city_id: string }) => byCity(city_id)),
        claimUnclaimed: vi.fn(async ({ relic_code }: { relic_code: RelicCode }) => [ ...this.copies.values() ]
          .filter(copy => copy.relic_code === relic_code && copy.state === 'unclaimed')
          .sort((a, b) => a.copy_index - b.copy_index)[0] ?? null),
        insertMissingCopies: vi.fn(async (rows: Pick<RelicCopyRecord, 'relic_code' | 'copy_index' | 'dormant'>[]) => {
          let created = 0
          for (const row of rows) {
            if ([ ...this.copies.values() ].some(copy => copy.relic_code === row.relic_code && copy.copy_index === row.copy_index)) {
              continue
            }
            const copy_id = id()
            this.copies.set(copy_id, {
              id: copy_id,
              ...row,
              state: 'unclaimed',
              player_id: null,
              city_id: null,
              acquired_at: null,
              acquired_via: null,
              cooldowns: {},
              last_transfer_at: null,
              rebuild_finishes_at: null,
              rebuild_cost: null,
              transit_from_city_id: null,
              transit_to_city_id: null,
              transit_arrive_at: null,
            })
            created += 1
          }
          return created
        }),
        update: vi.fn(async (copy: RelicCopyRecord) => {
          this.copies.set(copy.id, { ...copy })
        }),
        createEffect: vi.fn(async (effect: RelicEffectRecord) => {
          this.effects.set(effect.id, effect)
        }),
        listLiveEffects: vi.fn(async ({
          player_id,
          at,
        }: { player_id: string, at: number }) => [ ...this.effects.values() ].filter(effect => effect.player_id === player_id && effect.ends_at > at)),
        listLiveEffectsByCopy: vi.fn(async ({
          copy_id,
          at,
        }: { copy_id: string, at: number }) => [ ...this.effects.values() ].filter(effect => effect.copy_id === copy_id && effect.ends_at > at)),
        getEffect: vi.fn(async (effect_id: string) => this.effects.get(effect_id) ?? null),
        deleteEffectsByCopy: vi.fn(async (copy_id: string) => {
          for (const effect of [ ...this.effects.values() ]) {
            if (effect.copy_id === copy_id) {
              this.effects.delete(effect.id)
            }
          }
        }),
        listKnowledge: vi.fn(async ({ player_id }: { player_id: string }) => this.knowledge.filter(entry => entry.player_id === player_id)),
        addKnowledge: vi.fn(async (record: RelicKnowledgeRecord) => {
          if (this.knowledge.some(entry => entry.player_id === record.player_id && entry.relic_code === record.relic_code && entry.power_id === record.power_id)) {
            return false
          }
          this.knowledge.push(record)
          return true
        }),
        listSeen: vi.fn(async ({ player_id }: { player_id: string }) => [ ...this.seen ]
          .filter(key => key.startsWith(`${player_id}:`))
          .map(key => key.split(':')[1])),
        addSeen: vi.fn(async ({
          player_id,
          relic_code,
        }: { player_id: string, relic_code: RelicCode }) => {
          this.seen.add(`${player_id}:${relic_code}`)
        }),
        createStudy: vi.fn(async (study: RelicStudyRecord) => {
          this.studies.set(study.id, study)
        }),
        getStudyById: vi.fn(async (study_id: string) => this.studies.get(study_id) ?? null),
        getStudyByCity: vi.fn(async (city_id: string) => [ ...this.studies.values() ].find(study => study.city_id === city_id) ?? null),
        getStudyByCopy: vi.fn(async (copy_id: string) => [ ...this.studies.values() ].find(study => study.copy_id === copy_id) ?? null),
        listStudies: vi.fn(async () => [ ...this.studies.values() ]),
        deleteStudy: vi.fn(async (study_id: string) => {
          this.studies.delete(study_id)
        }),
        hasFiredWorldTrigger: vi.fn(async ({
          copy_id,
          power_id,
          player_id,
        }: { copy_id: string, power_id: string, player_id: string }) => this.triggers.has(`${copy_id}:${power_id}:${player_id}`)),
        recordWorldTrigger: vi.fn(async ({
          copy_id,
          power_id,
          player_id,
        }: { copy_id: string, power_id: string, player_id: string }) => {
          this.triggers.add(`${copy_id}:${power_id}:${player_id}`)
        }),
      },
    } as unknown as Repository
  }
}
