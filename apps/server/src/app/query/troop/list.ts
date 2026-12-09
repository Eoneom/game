import { Factory } from '#app/factory'
import { GenericQuery } from '#query/generic'
import { TroopEntity } from '#core/troop/entity'
import { CityError } from '#core/city/error'
import { TroopService } from '#core/troop/service'
import { CellEntity } from '#core/world/cell/entity'
import { OutpostError } from '#core/outpost/error'
import { CountCostValue } from '#core/pricing/value/count'
import { TroopCode } from '#core/troop/constant/code'
import { TechnologyCode } from '#core/technology/constant/code'
import { BuildingCode } from '#core/building/constant/code'
import { PricingService } from '#core/pricing/service'
import { OngoingRecruitment } from '#core/troop/type'
import { TroopRecruitQueueEntity } from '#core/troop/recruit-queue-entity'
import { BuildingService } from '#core/building/service'
import { CarrierReservation } from '#core/exchange/type'
import { RequirementService } from '#core/requirement/service'
import { RequirementValue } from '#core/requirement/value/requirement'
import { stackUpkeep } from '#core/troop/upkeep'

type Location = { type: 'city', city_id: string } | { type: 'outpost', outpost_id: string }

interface TroopListQueryRequest {
  location: Location
  player_id: string
}

export interface TroopListPendingRecruitment extends OngoingRecruitment {
  troop_id: string
}

export interface TroopListQueryResponse {
  troops: TroopEntity[]
  /** Per-unit cost of each listed troop code, same inputs as `TroopGetQuery`. */
  costs: Record<TroopCode, CountCostValue>
  /** Recruitment requirement of each listed troop code (slice 043). */
  requirements: Record<TroopCode, RequirementValue>
  pending_recruitment: TroopListPendingRecruitment | null
  /** Waiting batches of the city (oldest first); always empty for outposts. */
  recruit_queue: TroopRecruitQueueEntity[]
  /** Waiting slots available in the city (0 until its command center is built). */
  recruit_queue_limit: number
  /** Carriers held by the player's open exchange orders of the city (slice 035); empty for outposts. */
  exchange_reservations: CarrierReservation[]
  /** Carriers assigned to the player's resource routes leaving from here while home (slice 061). */
  route_reservations: CarrierReservation[]
  /** Slice 077: Upkeep per unit and game hour here, with the owner's Rationnement and the city's Réfectoire. */
  upkeep_per_hour: Record<TroopCode, number>
}

export class TroopListQuery extends GenericQuery<TroopListQueryRequest, TroopListQueryResponse> {
  constructor() {
    super({ name: 'troop:list' })
  }

  protected async get({
    location,
    player_id
  }: TroopListQueryRequest): Promise<TroopListQueryResponse> {
    const cell = await this.getCellOfLocation({
      player_id,
      location
    })

    const [
      troops,
      cloning_factory_level,
      replication_catalyst_level,
      pending_recruit,
      recruit_queue,
      command_center_level,
      exchange_reservations,
      route_reservations,
    ] = await Promise.all([
      this.repository.troop.listInCell({
        cell_id: cell.id,
        player_id
      }),
      location.type === 'city' ? this.repository.building.getLevel({
        city_id: location.city_id,
        code: BuildingCode.CLONING_FACTORY
      }): 0,
      this.repository.technology.getLevel({
        player_id,
        code: TechnologyCode.REPLICATION_CATALYST
      }),
      location.type === 'city'
        ? Factory.getJobQueue().getPendingTroopRecruitProgress({ city_id: location.city_id })
        : Promise.resolve(null),
      location.type === 'city'
        ? this.repository.troop_recruit_queue.listByCity({ city_id: location.city_id })
        : Promise.resolve([]),
      location.type === 'city'
        ? this.repository.building.getLevel({
          city_id: location.city_id,
          code: BuildingCode.COMMAND_CENTER
        })
        : Promise.resolve(0),
      location.type === 'city'
        ? this.repository.exchange.listReservedInCell({
          cell_id: cell.id,
          player_id
        })
        : Promise.resolve([]),
      Factory.getResourceRoutePort().reservedCarriers({
        cell_id: cell.id,
        player_id,
      }),
    ])

    const costs = troops.reduce((acc, troop) => {
      const cost = PricingService.getTroopCost({
        code: troop.code,
        count: 1,
        cloning_factory_level,
        replication_catalyst_level
      })

      return {
        ...acc,
        [troop.code]: cost
      }
    }, {} as Record<TroopCode, CountCostValue>)

    const requirements = troops.reduce((acc, troop) => ({
      ...acc,
      [troop.code]: RequirementService.getTroopRequirement({ troop_code: troop.code })
    }), {} as Record<TroopCode, RequirementValue>)

    const upkeep_per_hour = await this.upkeepPerHour({
      location,
      player_id,
      codes: troops.map(troop => troop.code),
    })

    return {
      upkeep_per_hour,
      troops: TroopService.sortTroops({ troops }),
      costs,
      requirements,
      pending_recruitment: pending_recruit
        ? {
          troop_id: pending_recruit.troop_id,
          finish_at: pending_recruit.finish_at,
          remaining_count: pending_recruit.remaining_count,
          last_progress: pending_recruit.last_progress,
          started_at: pending_recruit.started_at
        }
        : null,
      recruit_queue,
      recruit_queue_limit: BuildingService.getRecruitQueueLimit({ command_center_level }),
      exchange_reservations,
      route_reservations,
    }
  }

  /** En ville in a city (its Réfectoire), En campagne on an outpost (Vivres de campagne), slice 077. */
  private async upkeepPerHour({
    location,
    player_id,
    codes,
  }: {
    location: Location
    player_id: string
    codes: TroopCode[]
  }): Promise<Record<TroopCode, number>> {
    const [
      rationing_level,
      field_rations_level,
      refectory_level,
    ] = await Promise.all([
      this.repository.technology.getLevel({
        player_id,
        code: TechnologyCode.RATIONING,
      }),
      this.repository.technology.getLevel({
        player_id,
        code: TechnologyCode.FIELD_RATIONS,
      }),
      location.type === 'city'
        ? this.repository.building.getLevel({
          city_id: location.city_id,
          code: BuildingCode.REFECTORY,
        })
        : Promise.resolve(0),
    ])
    return Object.fromEntries(codes.map(code => [
      code,
      stackUpkeep({
        code,
        count: 1,
        position: location.type === 'city' ? 'en_ville' : 'en_campagne',
        refectory_level,
        levels: {
          rationing_level,
          field_rations_level,
        },
      }),
    ])) as Record<TroopCode, number>
  }

  private async getCellOfLocation({
    player_id,
    location
  }: {
    player_id: string
    location: Location
  }): Promise<CellEntity> {
    if (location.type === 'city') {
      const city = await this.repository.city.get(location.city_id)
      if (!city.isOwnedBy(player_id)) {
        throw new Error(CityError.NOT_OWNER)
      }

      return this.repository.cell.getById(city.cell_id)
    }

    const outpost = await this.repository.outpost.getById(location.outpost_id)
    if (!outpost.isOwnedBy(player_id)) {
      throw new Error(OutpostError.NOT_OWNER)
    }

    return this.repository.cell.getById(outpost.cell_id)
  }
}
