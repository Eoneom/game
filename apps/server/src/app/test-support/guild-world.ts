import { vi } from 'vitest'
import { Factory } from '#adapter/factory'
import { EngineGuildPort } from '#app/service/guild/engine'
import type { JobQueue } from '#app/port/job-queue'
import type { GuildJobFilter } from '#app/port/repository/guild'
import type { Repository } from '#app/port/repository/generic'
import { ProductionService } from '#app/service/production'
import { CityEntity } from '#core/city/entity'
import type { ReportEntity } from '#core/communication/report/entity'
import { FactionCode } from '#core/faction/constant/code'
import type { GuildCode } from '#core/guild/constant/code'
import type { ReportGuildMetadata } from '#core/guild/report'
import {
  EMPTY_GUILD_PLAYER_STATE,
  type GuildJob,
  type GuildMembership,
} from '#core/guild/type'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import { CellEntity } from '#core/world/cell/entity'
import type { Coordinates } from '#core/world/value/coordinates'
import { Terrain } from '#core/world/value/terrain'
import { id } from '#shared/identification'
import type { Resource } from '#shared/resource'

/**
 * In-memory world for guild board tests (slice 056): players with their guild columns, cities with stocks, jobs and
 * guild reports. Binds the guild engine and installs itself through `Factory`.
 */
export class GuildWorld {
  readonly memberships = new Map<string, GuildMembership>()
  readonly names = new Map<string, string>()
  readonly cells = new Map<string, CellEntity>()
  readonly cities = new Map<string, CityEntity>()
  readonly stocks = new Map<string, ResourceStockEntity>()
  readonly jobs = new Map<string, GuildJob>()
  readonly reports: { report: ReportEntity, metadata: ReportGuildMetadata }[] = []
  readonly building_levels = new Map<string, Record<string, number>>()

  addPlayer({
    name,
    faction_code = FactionCode.THE_CONFEDERATION,
    guild_code = null,
  }: {
    name: string
    faction_code?: FactionCode
    guild_code?: GuildCode | null
  }): string {
    const player_id = id()
    this.names.set(player_id, name)
    this.memberships.set(player_id, {
      player_id,
      faction_code,
      system_controlled: false,
      guild_code,
      joined_at: guild_code ? 0 : null,
      left_at: null,
      change_count: 0,
      boost_steps: 0,
      strikes: {
        at: [],
        ban_until: null,
      },
      state: { ...EMPTY_GUILD_PLAYER_STATE },
    })
    return player_id
  }

  addCity({
    player_id,
    coordinates,
    stock = {},
  }: {
    player_id: string
    coordinates: Coordinates
    stock?: Partial<Resource>
  }): CityEntity {
    const cell = CellEntity.create({
      id: id(),
      coordinates,
      terrain: Terrain.PLAIN,
      resource_coefficient: {
        plastic: 1,
        mushroom: 1,
        plasma: 1,
        water: 1,
      },
      solar_coefficient: 1,
    })
    this.cells.set(cell.id, cell)
    const city = CityEntity.create({
      id: id(),
      player_id,
      name: `Ville de ${this.names.get(player_id)}`,
      cell_id: cell.id,
    })
    this.cities.set(city.id, city)
    this.stocks.set(cell.id, ResourceStockEntity.create({
      id: id(),
      cell_id: cell.id,
      plastic: stock.plastic ?? 0,
      mushroom: stock.mushroom ?? 0,
      plasma: stock.plasma ?? 0,
      water: stock.water ?? 0,
      last_plastic_gather: 0,
      last_mushroom_gather: 0,
      last_plasma_gather: 0,
      last_water_gather: 0,
    }))
    return city
  }

  stockOf(city: CityEntity): ResourceStockEntity {
    return this.stocks.get(city.cell_id) as ResourceStockEntity
  }

  private matches(job: GuildJob, filter: GuildJobFilter): boolean {
    return (!filter.faction_code || job.faction_code === filter.faction_code)
      && (!filter.guild_code || job.guild_code === filter.guild_code)
      && (!filter.statuses || filter.statuses.length === 0 || filter.statuses.includes(job.status))
      && (!filter.requester_id || job.requester_id === filter.requester_id)
      && (!filter.taker_id || job.taker_id === filter.taker_id)
      && (!filter.service_codes || filter.service_codes.length === 0 || filter.service_codes.includes(job.service_code))
  }

  install(): void {
    Factory.setGuildPort(new EngineGuildPort())
    vi.spyOn(ProductionService, 'getCityWarehousesCapacity').mockResolvedValue({
      plastic: 1_000_000,
      mushroom: 1_000_000,
      plasma: 1_000_000,
    } as never)
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({ scheduleTroopMovementFinish: vi.fn() } as unknown as JobQueue)
    const cityOrThrow = (city_id: string) => {
      const city = this.cities.get(city_id)
      if (!city) {
        throw new Error('city:not-found')
      }
      return city
    }
    const repository = {
      guild: {
        getMembership: async (player_id: string) => {
          const membership = this.memberships.get(player_id)
          if (!membership) {
            throw new Error('player:not-found')
          }
          return structuredClone(membership)
        },
        saveMembership: async (membership: GuildMembership) => {
          this.memberships.set(membership.player_id, structuredClone(membership))
        },
        listMembers: async () => [ ...this.memberships.values() ].filter(entry => entry.guild_code),
        createJob: async (job: GuildJob) => {
          this.jobs.set(job.id, structuredClone(job))
        },
        saveJob: async (job: GuildJob) => {
          this.jobs.set(job.id, structuredClone(job))
        },
        getJob: async (job_id: string) => {
          const job = this.jobs.get(job_id)
          if (!job) {
            throw new Error('guild:job-not-found')
          }
          return structuredClone(job)
        },
        listJobs: async (filter: GuildJobFilter) => [ ...this.jobs.values() ].filter(job => this.matches(job, filter)).map(job => structuredClone(job)),
        countJobs: async (filter: GuildJobFilter) => [ ...this.jobs.values() ].filter(job => this.matches(job, filter)).length,
        listDue: async ({
          at,
          expired_before,
        }: { at: number, expired_before: number }) => [ ...this.jobs.values() ]
          .filter(job => (job.status === 'taken' && job.deadline_at !== null && job.deadline_at <= at)
            || (job.status === 'open' && job.posted_at <= expired_before))
          .map(job => structuredClone(job)),
      },
      player: {
        get: async (player_id: string) => {
          const membership = this.memberships.get(player_id)
          if (!membership) {
            throw new Error('player:not-found')
          }
          return {
            id: player_id,
            name: this.names.get(player_id),
            faction_code: membership.faction_code,
            system_controlled: false,
          }
        },
      },
      city: {
        get: async (city_id: string) => cityOrThrow(city_id),
        list: async ({ player_id }: { player_id: string }) => [ ...this.cities.values() ].filter(city => city.player_id === player_id),
      },
      cell: {
        getById: async (cell_id: string) => this.cells.get(cell_id),
        getCell: async ({ coordinates }: { coordinates: Coordinates }) => {
          const cell = [ ...this.cells.values() ].find(entry => entry.coordinates.x === coordinates.x && entry.coordinates.y === coordinates.y)
          if (!cell) {
            throw new Error('cell:not-found')
          }
          return cell
        },
      },
      resource_stock: {
        getByCellId: async ({ cell_id }: { cell_id: string }) => this.stocks.get(cell_id),
        updateOne: async (stock: ResourceStockEntity) => {
          this.stocks.set(stock.cell_id, stock)
        },
      },
      building: { getMaxLevelsForPlayer: async ({ player_id }: { player_id: string }) => this.building_levels.get(player_id) ?? {} },
      report: {
        createGuildReport: async ({
          report,
          metadata,
        }: { report: ReportEntity, metadata: ReportGuildMetadata }) => {
          this.reports.push({
            report,
            metadata,
          })
        },
      },
    }
    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
  }
}
