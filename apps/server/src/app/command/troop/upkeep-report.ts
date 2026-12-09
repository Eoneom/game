import { Factory } from '#app/factory'
import { ReportEntity } from '#core/communication/report/entity'
import { ReportType } from '#core/communication/value/report-type'
import type { TroopCode } from '#core/troop/constant/code'
import type {
  DesertionLoss,
  ReportUpkeepMetadata,
  UpkeepReportKind,
} from '#core/troop/view'
import type { Coordinates } from '#core/world/value/coordinates'
import { id } from '#shared/identification'

/** The figures every `upkeep` report carries. */
export type UpkeepReportFigures = Pick<ReportUpkeepMetadata, 'rate_per_hour' | 'mushroom_production_per_hour' | 'reserves_hours' | 'shortage_since'>

const EMPTY_DETAILS: Omit<ReportUpkeepMetadata, 'kind' | keyof UpkeepReportFigures | 'deficit_per_hour'> = {
  desertion_from: null,
  losses: [],
  coverages: [],
  period_start: null,
  period_end: null,
  desertion_rate_per_hour: null,
  total_deserted: 0,
}

/** Units per code over every place (the report's `troops` list). */
const byCode = (losses: DesertionLoss[]): { code: TroopCode, count: number }[] => {
  const totals = new Map<TroopCode, number>()
  for (const loss of losses) {
    totals.set(loss.code, (totals.get(loss.code) ?? 0) + loss.count)
  }
  return [ ...totals ].map(([
    code,
    count,
  ]) => ({
    code,
    count,
  }))
}

/** One `upkeep` report (slice 077 §7) with its `report_upkeep` row; returns its id. */
export async function writeUpkeepReport({
  player_id,
  kind,
  figures,
  details = {},
  coordinates,
  at,
}: {
  player_id: string
  kind: UpkeepReportKind
  figures: UpkeepReportFigures
  details?: Partial<typeof EMPTY_DETAILS>
  /** Where the report points: the Player's first city. */
  coordinates: Coordinates
  at: number
}): Promise<string> {
  const repository = Factory.getRepository()
  const metadata: ReportUpkeepMetadata = {
    kind,
    ...figures,
    deficit_per_hour: Math.max(0, figures.rate_per_hour - figures.mushroom_production_per_hour),
    ...EMPTY_DETAILS,
    ...details,
  }
  const report = ReportEntity.create({
    id: id(),
    type: ReportType.UPKEEP,
    was_read: false,
    player_id,
    troops: byCode(metadata.losses),
    recorded_at: at,
    origin: coordinates,
    destination: coordinates,
  })
  await repository.report.create(report)
  await repository.player_upkeep.saveReport({
    report_id: report.id,
    metadata,
  })
  return report.id
}
