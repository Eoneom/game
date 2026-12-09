import { vi } from 'vitest'
import { Factory } from '#app/factory'
import { EngineOccupationPort } from '#app/service/occupation/engine'
import type { JobQueue } from '#app/port/job-queue'
import type { Repository } from '#app/port/repository/generic'
import type {
  SettlementOccupationState,
  SettlementRef,
} from '#app/port/repository/occupation'
import { ProductionService } from '#app/service/production'
import { FieldWorld } from '#app/test-support/field-world'
import type { BuildingCode } from '#core/building/constant/code'
import { CityEntity } from '#core/city/entity'
import type { MilitiaState } from '#core/city/militia'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import type { DefenseCode } from '#core/defense/constant/code'
import { RESISTANCE_START } from '#core/occupation/constant'
import type { Occupation } from '#core/occupation/entity'
import type {
  ReportOccupationMetadata,
  ReportOccupationSabotageMetadata,
} from '#core/occupation/report'
import { EMPTY_TRIBUTE } from '#core/occupation/service'
import { OutpostEntity } from '#core/outpost/entity'
import type { BattleRecordDelta } from '#core/player/battle-record'
import type { RelicStudyRecord } from '#core/relic/type'
import type {
  TerraformProject,
  TerraformWork,
} from '#core/terraform/type'
import type { Coordinates } from '#core/world/value/coordinates'
import type { Resource } from '#shared/resource'

/** A frozen defense batch as the job queue keeps it (slice 029 progress job). */
interface PendingDefenseBuild {
  player_id: string
  city_id: string
  defense_code: DefenseCode
  remaining_count: number
  finish_at: number
  started_at: number
  last_progress: number
  total_count?: number
}

const placeKey = ({
  kind,
  id,
}: SettlementRef): string => `${kind}:${id}`

/**
 * In-memory world for the occupation specs (slice 070): the 068 field world (map, troops, movements, posts, battles,
 * reports, stocks) plus occupations, their reports, the militia and répit columns, buildings, the work an occupation
 * pauses (terraforming, relic study, defense batch) and the battle record deltas. Binds the engine occupation port.
 */
export class OccupationWorld extends FieldWorld {
  occupations = new Map<string, Occupation>()
  occupation_reports: { report_id: string, metadata: ReportOccupationMetadata }[] = []
  sabotage_reports: { report_id: string, metadata: ReportOccupationSabotageMetadata }[] = []
  settlement_states = new Map<string, SettlementOccupationState>()
  buildings = new Map<string, { code: BuildingCode, level: number }[]>()
  default_strategies = new Map<string, CombatStrategy>()
  battle_record_deltas: BattleRecordDelta[] = []
  terraform_projects = new Map<string, TerraformProject>()
  terraform_works = new Map<string, TerraformWork>()
  relic_studies = new Map<string, RelicStudyRecord>()
  pending_defense = new Map<string, PendingDefenseBuild>()
  warehouses: Resource = {
    plastic: 1_000_000,
    mushroom: 1_000_000,
    plasma: 1_000_000,
    water: 1_000_000,
  }

  install(): this {
    super.install()
    Factory.setOccupationPort(new EngineOccupationPort())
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
      scheduleOccupationTick: job('occupation.tick'),
      scheduleDefenseBuildProgress: job('defense.build.progress'),
      cancelDefenseBuildProgress: vi.fn(async ({ city_id }: { city_id: string }) => {
        this.pending_defense.delete(city_id)
        this.jobs.push({
          name: 'defense.build.progress:cancel',
          args: { city_id },
        })
      }),
      getPendingDefenseBuildProgress: vi.fn(async ({ city_id }: { city_id: string }) => this.pending_defense.get(city_id) ?? null),
      scheduleTerraformJob: job('terraform'),
      scheduleRelicJob: job('relic'),
    } as unknown as JobQueue)
    vi.spyOn(ProductionService, 'getCityWarehousesCapacity').mockImplementation(async () => ({
      plastic: this.warehouses.plastic,
      mushroom: this.warehouses.mushroom,
    }))
    vi.spyOn(ProductionService, 'getOutpostWarehousesCapacity').mockImplementation(async () => ({
      plastic: this.warehouses.plastic,
      mushroom: this.warehouses.mushroom,
      water: 0,
    }))
    return this
  }

  /** An open occupation of `place` by `occupier_player_id` (the garrison troops are added separately). */
  occupy({
    id,
    place,
    occupier_player_id,
    at,
    resistance = RESISTANCE_START,
    tribute = EMPTY_TRIBUTE,
    ...rest
  }: {
    id: string
    place: SettlementRef
    occupier_player_id: string
    at: number
    resistance?: number
    tribute?: Resource
  } & Partial<Occupation>): Occupation {
    const settlement = place.kind === 'city'
      ? this.cities.find(city => city.id === place.id)
      : this.outposts.find(outpost => outpost.id === place.id)
    if (!settlement) {
      throw new Error(`no settlement ${placeKey(place)}`)
    }
    const occupation: Occupation = {
      id,
      location_kind: place.kind,
      location_id: place.id,
      cell_id: settlement.cell_id,
      coordinates: this.cellById(settlement.cell_id).coordinates,
      owner_player_id: settlement.player_id,
      occupier_player_id,
      started_at: at,
      resistance,
      resistance_at: at,
      policy: 'normal',
      combat_strategy: CombatStrategy.BALANCED,
      tribute: { ...tribute },
      sabotage_carry: 0,
      sabotage_pending: {},
      sabotage_reported_at: at,
      sabotage_reported_resistance: resistance,
      revolt_cooldown_until: null,
      tribute_hauled: 0,
      start_battle_id: null,
      ended_at: null,
      end_reason: null,
      ...rest,
    }
    this.occupations.set(id, occupation)
    return occupation
  }

  setMilitia(place: SettlementRef, militia: MilitiaState): void {
    this.settlement_states.set(placeKey(place), {
      ...this.stateOf(place),
      militia,
    })
  }

  stateOf(place: SettlementRef): SettlementOccupationState {
    return this.settlement_states.get(placeKey(place)) ?? {
      militia: {
        count: 0,
        updated_at: null,
      },
      immune_until: null,
    }
  }

  stockAt(coordinates: Coordinates): Resource {
    return this.stocks.get(this.cellAt(coordinates).id) ?? { ...EMPTY_TRIBUTE }
  }

  movementsOf(player_id: string) {
    return [ ...this.movements.values() ].filter(movement => movement.player_id === player_id)
  }

  /** Troops riding a movement, summed by code. */
  cargoTroops(movement_id: string): Record<string, number> {
    const stack: Record<string, number> = {}
    for (const troop of this.troops.values()) {
      if (troop.movement_id === movement_id) {
        stack[troop.code] = (stack[troop.code] ?? 0) + troop.count
      }
    }
    return stack
  }

  protected buildRepository(): Repository {
    const base = super.buildRepository() as unknown as Record<string, Record<string, unknown>>
    const open = () => [ ...this.occupations.values() ].filter(occupation => occupation.ended_at === null)
    const copy = (occupation: Occupation | undefined) => occupation ? structuredClone(occupation) : null
    const cityOrThrow = (city_id: string): CityEntity => {
      const city = this.cities.find(candidate => candidate.id === city_id)
      if (!city) {
        throw new Error('city:not-found')
      }
      return CityEntity.create({
        ...city,
        default_combat_strategy: this.default_strategies.get(city_id) ?? null,
      })
    }
    const outpostOrThrow = (outpost_id: string): OutpostEntity => {
      const outpost = this.outposts.find(candidate => candidate.id === outpost_id)
      if (!outpost) {
        throw new Error('outpost:not-found')
      }
      return OutpostEntity.create({
        ...outpost,
        default_combat_strategy: this.default_strategies.get(outpost_id) ?? null,
      })
    }
    return {
      ...base,
      city: {
        ...base.city,
        get: vi.fn(async (city_id: string) => cityOrThrow(city_id)),
        searchByCell: vi.fn(async ({ cell_id }: { cell_id: string }) => {
          const city = this.cities.find(candidate => candidate.cell_id === cell_id)
          return city ? cityOrThrow(city.id) : null
        }),
      },
      outpost: {
        ...base.outpost,
        getById: vi.fn(async (outpost_id: string) => outpostOrThrow(outpost_id)),
        searchByCell: vi.fn(async ({ cell_id }: { cell_id: string }) => {
          const outpost = this.outposts.find(candidate => candidate.cell_id === cell_id)
          return outpost ? outpostOrThrow(outpost.id) : null
        }),
      },
      building: {
        ...base.building,
        list: vi.fn(async ({ city_id }: { city_id: string }) => this.buildings.get(city_id) ?? []),
      },
      occupation: {
        findById: vi.fn(async (occupation_id: string) => copy(this.occupations.get(occupation_id))),
        findByIdForUpdate: vi.fn(async (occupation_id: string) => copy(this.occupations.get(occupation_id))),
        findOpenAt: vi.fn(async (place: SettlementRef) => copy(open().find(occupation => occupation.location_kind === place.kind
          && occupation.location_id === place.id))),
        findOpenOnCell: vi.fn(async (cell_id: string) => copy(open().find(occupation => occupation.cell_id === cell_id))),
        listOpen: vi.fn(async () => open().map(occupation => structuredClone(occupation))),
        listOpenByOccupiers: vi.fn(async (player_ids: string[]) => open().filter(occupation => player_ids.includes(occupation.occupier_player_id))),
        listOpenByOwner: vi.fn(async (player_id: string) => open().filter(occupation => occupation.owner_player_id === player_id)),
        listOpenByOwners: vi.fn(async (player_ids: string[]) => open().filter(occupation => player_ids.includes(occupation.owner_player_id))),
        save: vi.fn(async (occupation: Occupation) => {
          this.occupations.set(occupation.id, structuredClone(occupation))
        }),
        saveTributes: vi.fn(async (rows: { id: string, tribute: Resource }[]) => {
          for (const row of rows) {
            const occupation = this.occupations.get(row.id)
            if (occupation) {
              occupation.tribute = { ...row.tribute }
            }
          }
        }),
        getSettlementState: vi.fn(async (place: SettlementRef) => this.stateOf(place)),
        saveMilitia: vi.fn(async ({
          state,
          ...place
        }: SettlementRef & { state: MilitiaState }) => {
          this.setMilitia(place, state)
        }),
        setImmuneUntil: vi.fn(async ({
          until,
          ...place
        }: SettlementRef & { until: number | null }) => {
          this.settlement_states.set(placeKey(place), {
            ...this.stateOf(place),
            immune_until: until,
          })
        }),
        saveReport: vi.fn(async (entry: { report_id: string, metadata: ReportOccupationMetadata }) => {
          this.occupation_reports.push(entry)
        }),
        saveSabotageReport: vi.fn(async (entry: { report_id: string, metadata: ReportOccupationSabotageMetadata }) => {
          this.sabotage_reports.push(entry)
        }),
      },
      player_battle_record: {
        applyDeltas: vi.fn(async (deltas: BattleRecordDelta[]) => {
          this.battle_record_deltas.push(...deltas)
        }),
      },
      terraform: {
        findProjectByCity: vi.fn(async (city_id: string) => [ ...this.terraform_projects.values() ].find(project => project.city_id === city_id) ?? null),
        deleteProject: vi.fn(async (project_id: string) => {
          this.terraform_projects.delete(project_id)
        }),
        createProject: vi.fn(async (project: TerraformProject) => {
          this.terraform_projects.set(project.id, project)
        }),
        findWorkByOutpost: vi.fn(async (outpost_id: string) => [ ...this.terraform_works.values() ].find(work => work.outpost_id === outpost_id) ?? null),
        saveWork: vi.fn(async (work: TerraformWork) => {
          this.terraform_works.set(work.id, work)
        }),
      },
      relic: {
        getStudyByCity: vi.fn(async (city_id: string) => [ ...this.relic_studies.values() ].find(study => study.city_id === city_id) ?? null),
        deleteStudy: vi.fn(async (study_id: string) => {
          this.relic_studies.delete(study_id)
        }),
        createStudy: vi.fn(async (study: RelicStudyRecord) => {
          this.relic_studies.set(study.id, study)
        }),
      },
    } as unknown as Repository
  }
}

