import { Factory } from '#adapter/factory'
import { BuildingCode } from '#core/building/constant/code'
import { ReportEntity } from '#core/communication/report/entity'
import { ReportType } from '#core/communication/value/report-type'
import { AppEvent } from '#core/events'
import { TerraformService } from '#core/terraform/service'
import type {
  ReportTerraformMetadata,
  TerraformResource,
  TerraformTier,
} from '#core/terraform/type'
import type { CellEntity } from '#core/world/cell/entity'
import type { Coordinates } from '#core/world/value/coordinates'
import { id } from '#shared/identification'

/** Views, reports and events show coefficients to 4 decimals (no float noise such as 0.7979999…). */
const round4 = (value: number): number => Math.round(value * 10_000) / 10_000

/** Level of the city's Station de terraformation, 0 when the row is missing. */
export async function terraformStationLevel(city_id: string): Promise<number> {
  try {
    return await Factory.getRepository().building.getLevel({
      city_id,
      code: BuildingCode.TERRAFORMING_STATION,
    })
  } catch {
    return 0
  }
}

/** Base, bonus and effective coefficient of one resource of a cell. */
export function cellCoefficient(cell: CellEntity, resource: TerraformResource): {
  base: number
  bonus: number
  effective: number
} {
  const base = TerraformService.baseCoefficient({
    resource_coefficient: cell.base_resource_coefficient,
    solar_coefficient: cell.base_solar_coefficient,
  }, resource)
  const bonus = cell.improvement[resource]
  return {
    base,
    bonus,
    effective: round4(TerraformService.effectiveCoefficient(base, bonus)),
  }
}

/**
 * Adds one run of `tier` to the cell's bonus for `resource` (§1): what is left before 3.5 at most, read now, so a run
 * finishing after the cell reached the cap adds nothing.
 */
export async function applyTerraformRun({
  cell_id,
  resource,
  tier,
  at,
}: {
  cell_id: string
  resource: TerraformResource
  tier: TerraformTier
  at: number
}): Promise<{ gain: number, before: number, after: number }> {
  const repository = Factory.getRepository()
  const cell = await repository.cell.getById(cell_id)
  const {
    base, bonus, effective 
  } = cellCoefficient(cell, resource)
  const gain = TerraformService.appliedGain({
    base,
    bonus,
    tier,
  })
  if (gain <= 0) {
    return {
      gain: 0,
      before: effective,
      after: effective,
    }
  }
  const next = TerraformService.nextBonus({
    base,
    bonus,
    tier,
  })
  await repository.cell.saveImprovement({
    cell_id,
    resource,
    bonus: next,
    at,
  })
  return {
    gain,
    before: effective,
    after: round4(TerraformService.effectiveCoefficient(base, next)),
  }
}

/** `terraform` report to the settlement's owner (§5). */
export async function writeTerraformReport({
  player_id,
  coordinates,
  origin,
  metadata,
  at,
}: {
  player_id: string
  coordinates: Coordinates
  /** The convoy's source city, else the settlement itself. */
  origin?: Coordinates
  metadata: ReportTerraformMetadata
  at: number
}): Promise<string> {
  const repository = Factory.getRepository()
  const report = ReportEntity.create({
    id: id(),
    type: ReportType.TERRAFORM,
    player_id,
    origin: origin ?? coordinates,
    destination: coordinates,
    troops: [],
    recorded_at: at,
    was_read: false,
  })
  await repository.report.create(report)
  await repository.terraform.createReportMetadata({
    report_id: report.id,
    metadata,
  })
  return report.id
}

/** `terraform:started` / `terraform:finished` to the owner, once the transaction committed. */
export function emitTerraform({
  event,
  player_id,
  location,
  resource,
  tier,
  outcome,
  gain = 0,
  coefficient,
  report_id = null,
}: {
  event: AppEvent.TerraformStarted | AppEvent.TerraformFinished
  player_id: string
  location: { kind: 'city' | 'outpost', id: string }
  resource: TerraformResource
  tier: TerraformTier
  outcome: 'started' | 'finished' | 'cancelled'
  gain?: number
  coefficient: number
  report_id?: string | null
}): void {
  Factory.afterCommit(() => {
    Factory.getEventBus().emit(event, {
      player_id,
      location,
      resource,
      tier,
      outcome,
      gain,
      coefficient,
      report_id,
    })
  })
}
