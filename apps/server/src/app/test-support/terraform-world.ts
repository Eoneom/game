import { vi } from 'vitest'
import { Factory } from '#adapter/factory'
import { EngineTerraformPort } from '#app/service/terraform/engine'
import { AppService } from '#app/service'
import type {
  JobQueue, TerraformJobData 
} from '#app/port/job-queue'
import type { Repository } from '#app/port/repository/generic'
import type { TerraformRepository } from '#app/port/repository/terraform'
import { BuildingCode } from '#core/building/constant/code'
import { CityEntity } from '#core/city/entity'
import { CityError } from '#core/city/error'
import type { ReportEntity } from '#core/communication/report/entity'
import { FactionCode } from '#core/faction/constant/code'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostEntity } from '#core/outpost/entity'
import { OutpostError } from '#core/outpost/error'
import { PlayerEntity } from '#core/player/entity'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import { NO_IMPROVEMENT } from '#core/terraform/coefficient'
import type {
  CellImprovement,
  ReportTerraformMetadata,
  TerraformProject,
  TerraformResource,
  TerraformWork,
} from '#core/terraform/type'
import type { TroopCode } from '#core/troop/constant/code'
import { TroopEntity } from '#core/troop/entity'
import { TroopError } from '#core/troop/error'
import { MovementEntity } from '#core/troop/movement/entity'
import { CellEntity } from '#core/world/cell/entity'
import type { Coordinates } from '#core/world/value/coordinates'
import { Terrain } from '#core/world/value/terrain'
import { id } from '#shared/identification'
import type { Resource } from '#shared/resource'

/**
 * In-memory world for the terraforming specs (slice 060): players, cells with their base coefficients and
 * improvements, cities with a station level, outposts, troops, stocks, movements, projects, outpost orders, reports
 * and jobs. `bind()` installs it behind the Factory with the real terraform engine.
 */
export class TerraformWorld {
  players = new Map<string, PlayerEntity>()
  /** Base coefficients per cell; the improvement lives in `improvements`, as in the database. */
  cells = new Map<string, CellEntity>()
  improvements = new Map<string, CellImprovement>()
  cities = new Map<string, CityEntity>()
  station_levels = new Map<string, number>()
  outposts = new Map<string, OutpostEntity>()
  troops: TroopEntity[] = []
  stocks = new Map<string, ResourceStockEntity>()
  movements = new Map<string, MovementEntity>()
  projects = new Map<string, TerraformProject>()
  works = new Map<string, TerraformWork>()
  reports: ReportEntity[] = []
  terraform_reports = new Map<string, ReportTerraformMetadata>()
  movement_jobs: { movement_id: string, execute_at: number }[] = []
  terraform_jobs: (TerraformJobData & { execute_at: number })[] = []
  events: { event: string, payload: unknown }[] = []

  addPlayer(name: string): string {
    const player = PlayerEntity.create({
      id: id(),
      name,
      faction_code: FactionCode.THE_CONFEDERATION,
      system_controlled: false,
    })
    this.players.set(player.id, player)
    return player.id
  }

  addCell({
    x,
    y,
    plastic = 1,
    mushroom = 1,
    water = 1,
    solar = 1,
  }: {
    x: number
    y: number
    plastic?: number
    mushroom?: number
    water?: number
    solar?: number
  }): CellEntity {
    const cell = CellEntity.create({
      id: id(),
      coordinates: {
        x,
        y,
      },
      terrain: Terrain.PLAIN,
      resource_coefficient: {
        plastic,
        mushroom,
        plasma: 1,
        water,
      },
      solar_coefficient: solar,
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
    cell,
    station_level = 0,
    name = 'Cendrelune',
  }: {
    player_id: string
    cell: CellEntity
    station_level?: number
    name?: string
  }): CityEntity {
    const city = CityEntity.create({
      id: id(),
      player_id,
      name,
      cell_id: cell.id,
    })
    this.cities.set(city.id, city)
    this.station_levels.set(city.id, station_level)
    return city
  }

  addOutpost({
    player_id,
    cell,
    type = OutpostType.PERMANENT,
  }: {
    player_id: string
    cell: CellEntity
    type?: OutpostType
  }): OutpostEntity {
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

  setImprovement(cell_id: string, improvement: Partial<CellImprovement>): void {
    this.improvements.set(cell_id, {
      ...NO_IMPROVEMENT,
      ...this.improvements.get(cell_id),
      ...improvement,
    })
  }

  improvementOf(cell_id: string): CellImprovement {
    return this.improvements.get(cell_id) ?? { ...NO_IMPROVEMENT }
  }

  /** The cell as the repository returns it: effective coefficients from the base and the improvement. */
  cell(cell_id: string): CellEntity {
    const base = this.cells.get(cell_id) as CellEntity
    return CellEntity.create({
      id: base.id,
      coordinates: base.coordinates,
      terrain: base.terrain,
      resource_coefficient: base.base_resource_coefficient,
      solar_coefficient: base.base_solar_coefficient,
      improvement: this.improvements.get(cell_id),
    })
  }

  stationed(cell_id: string, code: TroopCode): number {
    return this.troops
      .filter(troop => troop.cell_id === cell_id && troop.movement_id === null && troop.code === code)
      .reduce((total, troop) => total + troop.count, 0)
  }

  workOf(outpost_id: string): TerraformWork | null {
    return [ ...this.works.values() ].find(work => work.outpost_id === outpost_id) ?? null
  }

  private cellAt(coordinates: Coordinates): CellEntity {
    const cell = [ ...this.cells.values() ].find(candidate => candidate.coordinates.x === coordinates.x
      && candidate.coordinates.y === coordinates.y)
    if (!cell) {
      throw new Error('no cell')
    }
    return this.cell(cell.id)
  }

  private saveTroop(troop: TroopEntity): void {
    const index = this.troops.findIndex(candidate => candidate.id === troop.id)
    if (index >= 0) {
      this.troops[index] = troop
    } else {
      this.troops.push(troop)
    }
  }

  private terraformRepository(): TerraformRepository {
    return {
      findProjectByCity: async city_id => [ ...this.projects.values() ].find(project => project.city_id === city_id) ?? null,
      findProject: async project_id => this.projects.get(project_id) ?? null,
      createProject: async project => {
        this.projects.set(project.id, { ...project })
      },
      deleteProject: async project_id => {
        this.projects.delete(project_id)
      },
      findWorkByOutpost: async outpost_id => this.workOf(outpost_id),
      findWork: async work_id => this.works.get(work_id) ?? null,
      findWorkByMovement: async movement_id => [ ...this.works.values() ].find(work => work.movement_id === movement_id) ?? null,
      listWorksByPlayer: async player_id => [ ...this.works.values() ].filter(work => work.player_id === player_id),
      createWork: async work => {
        this.works.set(work.id, { ...work })
      },
      saveWork: async work => {
        this.works.set(work.id, { ...work })
      },
      deleteWork: async work_id => {
        this.works.delete(work_id)
      },
      createReportMetadata: async ({
        report_id, metadata,
      }) => {
        this.terraform_reports.set(report_id, metadata)
      },
      getReportMetadata: async report_id => this.terraform_reports.get(report_id) ?? null,
    }
  }

  repository(): Repository {
    return {
      player: { get: async (player_id: string) => this.players.get(player_id) as PlayerEntity },
      building: {
        getLevel: async ({
          city_id, code,
        }: { city_id: string, code: BuildingCode }) => code === BuildingCode.TERRAFORMING_STATION
          ? this.station_levels.get(city_id) ?? 0
          : 0,
      },
      cell: {
        getCell: async ({ coordinates }: { coordinates: Coordinates }) => this.cellAt(coordinates),
        getById: async (cell_id: string) => this.cell(cell_id),
        getImprovement: async (cell_id: string) => this.improvementOf(cell_id),
        listImprovements: async () => [ ...this.improvements.entries() ].map(([
          cell_id,
          improvement,
        ]) => ({
          cell_id,
          improvement,
        })),
        saveImprovement: async ({
          cell_id, resource, bonus,
        }: { cell_id: string, resource: TerraformResource, bonus: number }) => {
          this.setImprovement(cell_id, { [resource]: bonus })
        },
      },
      city: {
        get: async (city_id: string) => {
          const city = this.cities.get(city_id)
          if (!city) {
            throw new Error(CityError.NOT_FOUND)
          }
          return city
        },
        list: async ({ player_id }: { player_id: string }) => [ ...this.cities.values() ].filter(city => city.player_id === player_id),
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
      },
      troop: {
        listInCell: async ({
          cell_id, player_id,
        }: { cell_id: string, player_id: string }) => this.troops.filter(troop => troop.cell_id === cell_id
          && troop.player_id === player_id
          && troop.movement_id === null),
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
      exchange: { listReservedInCell: async () => [] },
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
      terraform: this.terraformRepository(),
    } as unknown as Repository
  }

  /** Installs the world behind the Factory (repository, jobs, events) with the real terraform engine. */
  bind(): void {
    vi.spyOn(Factory, 'getRepository').mockReturnValue(this.repository())
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      scheduleTroopMovementFinish: async ({
        movement_id, execute_at,
      }: { movement_id: string, execute_at: number }) => {
        this.movement_jobs.push({
          movement_id,
          execute_at,
        })
        return 'job'
      },
      getPendingTroopMovementFinish: async ({ movement_id }: { movement_id: string }) => {
        const job = this.movement_jobs.find(candidate => candidate.movement_id === movement_id)
        return job
          ? {
            ...job,
            player_id: '',
            job_id: 'job',
          }
          : null
      },
      scheduleTerraformJob: async (job: TerraformJobData & { execute_at: number }) => {
        this.terraform_jobs.push(job)
        return 'job'
      },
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
      used: [ ...this.movements.values() ].filter(movement => movement.player_id === player_id).length,
      limit: 20,
      posts: 0,
    }))
    Factory.setTerraformPort(new EngineTerraformPort())
  }

  /** The last `terraform` report metadata written to a player. */
  lastTerraformReport(player_id: string): ReportTerraformMetadata | null {
    const report = [ ...this.reports ].reverse().find(candidate => candidate.player_id === player_id)
    return report ? this.terraform_reports.get(report.id) ?? null : null
  }
}
