import { Factory } from '#adapter/factory'
import {
  cellCoefficient,
  terraformStationLevel,
} from '#app/command/terraform/shared'
import { CityError } from '#core/city/error'
import {
  TERRAFORMING_STATION_MAX_LEVEL,
  TERRAFORM_CANCEL_REFUND,
  TERRAFORM_COEFFICIENT_CAP,
  TERRAFORM_TIERS,
  TERRAFORM_TRACKS,
} from '#core/terraform/constant'
import { TerraformService } from '#core/terraform/service'
import type {
  TerraformResource,
  TerraformTier,
} from '#core/terraform/type'
import type { CellEntity } from '#core/world/cell/entity'
import type {
  TerraformCityData,
  TerraformCoefficient,
  TerraformTierItem,
} from '@eoneom/api-client/src/endpoints/terraform/shared'

/** Base, bonus, effective value and cap of one resource of a cell. */
export const terraformCoefficient = (cell: CellEntity, resource: TerraformResource): TerraformCoefficient => {
  const {
    base, bonus, effective 
  } = cellCoefficient(cell, resource)
  return {
    resource,
    base,
    bonus,
    effective,
    cap_reached: TerraformService.isCapReached(base, bonus),
  }
}

/** One tier of a track or type: fixed gain and cost, and what it would add to this cell now. */
export const terraformTierItem = ({
  tier,
  coefficient,
}: {
  tier: TerraformTier
  coefficient: TerraformCoefficient
}): TerraformTierItem => ({
  tier,
  gain: TerraformService.gain(tier),
  applied_gain: TerraformService.appliedGain({
    base: coefficient.base,
    bonus: coefficient.bonus,
    tier,
  }),
  cost: TerraformService.cost({
    tier,
    resource: coefficient.resource,
  }),
  station_level: TerraformService.stationLevel(tier),
})

/** `GET /city/:city_id/terraform` (§5): the four tracks with the cell's coefficients, their tiers, the running project. */
export async function getCityTerraform({
  player_id,
  city_id,
}: {
  player_id: string
  city_id: string
}): Promise<TerraformCityData> {
  const repository = Factory.getRepository()
  const city = await repository.city.get(city_id)
  if (!city.isOwnedBy(player_id)) {
    throw new Error(CityError.NOT_OWNER)
  }
  const [
    station_level,
    cell,
    project,
  ] = await Promise.all([
    terraformStationLevel(city_id),
    repository.cell.getById(city.cell_id),
    repository.terraform.findProjectByCity(city_id),
  ])
  const duration_ms = TerraformService.durationMs({ station_level })

  return {
    city_id,
    station_level,
    station_max_level: TERRAFORMING_STATION_MAX_LEVEL,
    cap: TERRAFORM_COEFFICIENT_CAP,
    cancel_refund: TERRAFORM_CANCEL_REFUND,
    tracks: TERRAFORM_TRACKS.map(track => {
      const coefficient = terraformCoefficient(cell, TerraformService.trackResource(track))
      return {
        ...coefficient,
        track,
        tiers: TERRAFORM_TIERS.map(tier => ({
          ...terraformTierItem({
            tier,
            coefficient,
          }),
          unlocked: TerraformService.isTierUnlocked({
            tier,
            station_level,
          }),
          duration_ms,
        })),
      }
    }),
    project: project
      ? {
        track: project.track,
        tier: project.tier,
        resource: TerraformService.trackResource(project.track),
        started_at: project.started_at,
        finish_at: project.finish_at,
        refund: TerraformService.refund(TerraformService.cost({
          tier: project.tier,
          resource: TerraformService.trackResource(project.track),
        })),
      }
      : null,
  }
}
