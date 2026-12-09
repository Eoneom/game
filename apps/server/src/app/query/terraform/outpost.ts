import { Factory } from '#app/factory'
import { terraformStationLevel } from '#app/command/terraform/shared'
import { availableTroopsInCell } from '#app/command/terraform/work'
import {
  loadPathKnowledge,
  planMovementRoute,
} from '#app/command/troop/movement/route'
import {
  terraformCoefficient,
  terraformTierItem,
} from '#app/query/terraform/city'
import { AppService } from '#app/service'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostError } from '#core/outpost/error'
import {
  OUTPOST_TERRAFORM_TYPES,
  TERRAFORM_COEFFICIENT_CAP,
  TERRAFORM_TIERS,
} from '#core/terraform/constant'
import { TerraformService } from '#core/terraform/service'
import type {
  TerraformTier,
  TerraformWork,
} from '#core/terraform/type'
import { TroopCode } from '#core/troop/constant/code'
import { TroopService } from '#core/troop/service'
import type { CityEntity } from '#core/city/entity'
import type { CellEntity } from '#core/world/cell/entity'
import type { MapKnowledge } from '#core/world/fog/knowledge'
import type {
  TerraformOutpostData,
  TerraformSourceCity,
  TerraformWorkItem,
} from '#core/terraform/view'

/** A city that could send the convoy: station, stock, free engineers and, per tier, its carriers and travel time. */
async function sourceCity({
  player_id,
  city,
  outpost_cell,
  known,
}: {
  player_id: string
  city: CityEntity
  outpost_cell: CellEntity
  /** The player's known cells (slice 064), read once for every source city. */
  known: MapKnowledge | null
}): Promise<TerraformSourceCity> {
  const repository = Factory.getRepository()
  const [
    station_level,
    city_cell,
    stock,
    available,
    logistics,
    propulsion_level,
  ] = await Promise.all([
    terraformStationLevel(city.id),
    repository.cell.getById(city.cell_id),
    repository.resource_stock.getByCellId({ cell_id: city.cell_id }),
    availableTroopsInCell({
      cell_id: city.cell_id,
      player_id,
    }),
    AppService.getLogisticsModifier({ player_id }),
    AppService.getTacticalPropulsionLevel({ player_id }),
  ])
  const distance = await planMovementRoute({
    origin: city_cell.coordinates,
    destination: outpost_cell.coordinates,
    player_id,
    known,
  }).then(route => route.distance, () => null)

  const tiers = {} as TerraformSourceCity['tiers']
  for (const tier of TERRAFORM_TIERS) {
    const cost = TerraformService.cost({
      tier,
      resource: 'plastic',
    })
    let carriers: { code: TroopCode, count: number }[] | null
    try {
      carriers = TerraformService.pickCarriers({
        load: TroopService.getTransportLoad({ resources: cost }),
        available,
        carrier_capacity_multiplier: logistics.transport_capacity,
      })
    } catch {
      carriers = null
    }
    tiers[tier as TerraformTier] = {
      carriers,
      travel_ms: carriers && distance !== null
        ? TroopService.getMovementDuration({
          distance,
          troop_codes: carriers.map(carrier => carrier.code),
          propulsion_level,
          non_combat_speed_multiplier: logistics.non_combat_speed,
        })
        : null,
    }
  }

  return {
    city_id: city.id,
    name: city.name,
    coordinates: city_cell.coordinates,
    station_level,
    duration_ms: TerraformService.durationMs({ station_level }),
    engineer_duration_ms: TerraformService.durationMs({
      station_level,
      engineer: true,
    }),
    engineers: available.find(troop => troop.code === TroopCode.BUILDERS_ENGINEER)?.count ?? 0,
    stock: {
      plastic: stock.plastic,
      mushroom: stock.mushroom,
      plasma: stock.plasma,
      water: stock.water,
    },
    tiers,
  }
}

async function workItem(work: TerraformWork): Promise<TerraformWorkItem> {
  const pending = work.movement_id
    ? await Factory.getJobQueue().getPendingTroopMovementFinish({ movement_id: work.movement_id })
    : null
  return {
    type: work.type,
    tier: work.tier,
    resource: TerraformService.typeResource(work.type),
    status: work.status,
    source_city_id: work.source_city_id,
    movement_id: work.movement_id,
    arrive_at: pending?.execute_at ?? null,
    started_at: work.started_at,
    finish_at: work.finish_at,
    remaining_ms: work.remaining_ms,
    duration_ms: work.duration_ms,
  }
}

/** `GET /outpost/:outpost_id/terraform` (§5): plastic and mushroom of the cell, the three tiers, the order, the source cities. */
export async function getOutpostTerraform({
  player_id,
  outpost_id,
}: {
  player_id: string
  outpost_id: string
}): Promise<TerraformOutpostData> {
  const repository = Factory.getRepository()
  const outpost = await repository.outpost.getById(outpost_id)
  if (!outpost.isOwnedBy(player_id)) {
    throw new Error(OutpostError.NOT_OWNER)
  }
  const [
    cell,
    work,
    cities,
    known,
  ] = await Promise.all([
    repository.cell.getById(outpost.cell_id),
    repository.terraform.findWorkByOutpost(outpost_id),
    repository.city.list({ player_id }),
    loadPathKnowledge(player_id),
  ])

  return {
    outpost_id,
    permanent: outpost.type === OutpostType.PERMANENT,
    cap: TERRAFORM_COEFFICIENT_CAP,
    types: OUTPOST_TERRAFORM_TYPES.map(type => {
      const coefficient = terraformCoefficient(cell, TerraformService.typeResource(type))
      return {
        ...coefficient,
        type,
        tiers: TERRAFORM_TIERS.map(tier => terraformTierItem({
          tier,
          coefficient,
        })),
      }
    }),
    work: work ? await workItem(work) : null,
    sources: await Promise.all(cities.map(city => sourceCity({
      player_id,
      city,
      outpost_cell: cell,
      known,
    }))),
  }
}
