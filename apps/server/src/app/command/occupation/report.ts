import { Factory } from '#adapter/factory'
import { ReportEntity } from '#core/communication/report/entity'
import { ReportType } from '#core/communication/value/report-type'
import type { Occupation } from '#core/occupation/entity'
import type {
  ReportOccupationMetadata,
  ReportOccupationSabotageMetadata,
} from '#core/occupation/report'
import { id } from '#shared/identification'

/** One `occupation` report for each of `player_ids`; returns the report id per player. */
export async function writeOccupationReports({
  occupation,
  name,
  player_ids,
  metadata,
  at,
}: {
  occupation: Occupation
  name: string | null
  player_ids: string[]
  metadata: Omit<ReportOccupationMetadata, 'occupation_id' | 'location' | 'coordinates' | 'owner_player_id' | 'occupier_player_id' | 'started_at'>
  at: number
}): Promise<Record<string, string>> {
  const repository = Factory.getRepository()
  const ids: Record<string, string> = {}
  for (const player_id of [ ...new Set(player_ids) ]) {
    const report = ReportEntity.create({
      id: id(),
      type: ReportType.OCCUPATION,
      was_read: false,
      player_id,
      troops: [],
      recorded_at: at,
      origin: occupation.coordinates,
      destination: occupation.coordinates,
    })
    await repository.report.create(report)
    await repository.occupation.saveReport({
      report_id: report.id,
      metadata: {
        ...metadata,
        occupation_id: occupation.id,
        location: {
          kind: occupation.location_kind,
          id: occupation.location_id,
          name,
        },
        coordinates: occupation.coordinates,
        owner_player_id: occupation.owner_player_id,
        occupier_player_id: occupation.occupier_player_id,
        started_at: occupation.started_at,
      },
    })
    ids[player_id] = report.id
  }
  return ids
}

/** The 6-hourly `occupation_sabotage` report, for the occupier and the owner. */
export async function writeSabotageReports({
  occupation,
  name,
  metadata,
  at,
}: {
  occupation: Occupation
  name: string | null
  metadata: Pick<ReportOccupationSabotageMetadata, 'losses' | 'resistance_from' | 'resistance_to' | 'period_start' | 'period_end'>
  at: number
}): Promise<void> {
  const repository = Factory.getRepository()
  for (const player_id of [
    occupation.occupier_player_id,
    occupation.owner_player_id,
  ]) {
    const report = ReportEntity.create({
      id: id(),
      type: ReportType.OCCUPATION_SABOTAGE,
      was_read: false,
      player_id,
      troops: metadata.losses,
      recorded_at: at,
      origin: occupation.coordinates,
      destination: occupation.coordinates,
    })
    await repository.report.create(report)
    await repository.occupation.saveSabotageReport({
      report_id: report.id,
      metadata: {
        ...metadata,
        occupation_id: occupation.id,
        location: {
          kind: occupation.location_kind,
          id: occupation.location_id,
          name,
        },
        coordinates: occupation.coordinates,
        owner_player_id: occupation.owner_player_id,
        occupier_player_id: occupation.occupier_player_id,
      },
    })
  }
}
