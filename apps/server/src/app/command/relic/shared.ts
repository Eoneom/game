import { Factory } from '#adapter/factory'
import { onCopyAwakeForHolder } from '#app/command/relic/world-trigger'
import type {
  RelicDefinition,
  RelicPowerDefinition,
} from '#content/relics/schema'
import { ReportEntity } from '#core/communication/report/entity'
import { ReportType } from '#core/communication/value/report-type'
import { AppEvent } from '#core/events'
import type { RelicCode } from '#core/journal/constant/arc'
import { RelicError } from '#core/relic/error'
import type {
  RelicDispersalReason,
  RelicReportCity,
  ReportRelicMetadata,
} from '#core/relic/report'
import { RelicService } from '#core/relic/service'
import type {
  RelicAcquiredVia,
  RelicCopyRecord,
} from '#core/relic/type'
import { id } from '#shared/identification'

/** Shared steps of the relic commands (slice 050): content lookups, reports, acquisition and dispersal. */

export const relicDefinition = (code: RelicCode): RelicDefinition => {
  const relic = Factory.getRelicContent().by_code.get(code)
  if (!relic) {
    throw new Error(RelicError.UNKNOWN_RELIC)
  }
  return relic
}

export const relicName = (code: RelicCode): string => Factory.getRelicContent().by_code.get(code)?.name ?? code

export const findPower = (code: RelicCode, power_id: string): RelicPowerDefinition | null => relicDefinition(code).powers
  .find(power => power.id === power_id) ?? null

/** Name and coordinates of a city for reports and views; `null` when it no longer exists. */
export async function cityView(city_id: string | null): Promise<RelicReportCity | null> {
  if (!city_id) {
    return null
  }
  const repository = Factory.getRepository()
  try {
    const city = await repository.city.get(city_id)
    const cell = await repository.cell.getById(city.cell_id)
    return {
      id: city.id,
      name: city.name,
      coordinates: cell.coordinates,
    }
  } catch {
    return null
  }
}

/** A `relic` report for one player, located on the city concerned. */
export async function writeRelicReport({
  player_id,
  copy,
  metadata,
  at,
}: {
  player_id: string
  copy: Pick<RelicCopyRecord, 'id' | 'relic_code' | 'copy_index'>
  metadata: Omit<ReportRelicMetadata, 'relic' | 'copy_index'>
  at: number
}): Promise<string> {
  const coordinates = metadata.city?.coordinates ?? metadata.to_city?.coordinates ?? metadata.from_city?.coordinates ?? {
    x: 0,
    y: 0,
  }
  const report = ReportEntity.create({
    id: id(),
    type: ReportType.RELIC,
    was_read: false,
    player_id,
    troops: [],
    recorded_at: at,
    origin: coordinates,
    destination: coordinates,
  })
  await Factory.getRepository().report.createRelicReport({
    report,
    copy_id: copy.id,
    metadata: {
      ...metadata,
      relic: {
        code: copy.relic_code,
        name: relicName(copy.relic_code),
      },
      copy_index: copy.copy_index,
    },
  })
  return report.id
}

/** Holding limits for a would-be holder, read under lock (slice 050 « Holding limits »). */
export async function holdCheck({
  player_id,
  relic_code,
}: { player_id: string, relic_code: RelicCode }) {
  const copies = await Factory.getRepository().relic.lockByPlayer({ player_id })
  return RelicService.canHold(copies, relic_code)
}

/** A copy back in the world, empty-handed (slice 050 « Dispersal »). */
export const unclaimedCopy = (copy: RelicCopyRecord): RelicCopyRecord => ({
  ...copy,
  state: 'unclaimed',
  dormant: relicDefinition(copy.relic_code).starts_dormant,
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

/** Ends the running effects and the study of a copy that changes hands or leaves the world. */
export async function clearCopyActivity(copy: RelicCopyRecord): Promise<void> {
  const repository = Factory.getRepository()
  await repository.relic.deleteEffectsByCopy(copy.id)
  const study = await repository.relic.getStudyByCopy(copy.id)
  if (study) {
    await repository.relic.deleteStudy(study.id)
  }
}

/**
 * « La relique se perd dans les ruines »: the copy returns to `unclaimed`, its effects and cooldowns end, its dormant
 * flag goes back to the relic's. The previous holder gets a report and `relic:lost`.
 */
export async function disperseCopy({
  copy,
  reason,
  at,
}: {
  copy: RelicCopyRecord
  reason: RelicDispersalReason
  at: number
}): Promise<RelicCopyRecord> {
  const repository = Factory.getRepository()
  const previous_player_id = copy.player_id
  const city = await cityView(copy.city_id ?? copy.transit_to_city_id)
  await clearCopyActivity(copy)
  const released = unclaimedCopy(copy)
  await repository.relic.update(released)
  if (previous_player_id) {
    await writeRelicReport({
      player_id: previous_player_id,
      copy,
      metadata: {
        event: 'dispersed',
        city,
        reason,
      },
      at,
    })
    Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.RelicLost, {
      player_id: previous_player_id,
      copy_id: copy.id,
      relic_code: copy.relic_code,
      reason: 'dispersed',
    }))
  }
  Factory.getLogger('app:command:relic').info('relic copy dispersed', {
    copy_id: copy.id,
    relic_code: copy.relic_code,
    reason,
  })
  return released
}

/**
 * Makes `player_id` the holder of `copy` in `city_id` (rebuild finish, excavation, theft, admin assign), in the
 * caller's transaction: row update, `relic_seen`, `relics_obtained` (not for an admin assign), `relic:acquired`, and
 * the world powers that fire on acquisition or after holding it a while. Cooldowns are kept (theft keeps them).
 */
export async function acquireCopy({
  copy,
  player_id,
  city_id,
  via,
  at,
}: {
  copy: RelicCopyRecord
  player_id: string
  city_id: string
  via: RelicAcquiredVia
  at: number
}): Promise<RelicCopyRecord> {
  const repository = Factory.getRepository()
  const held: RelicCopyRecord = {
    ...copy,
    state: 'held',
    player_id,
    city_id,
    acquired_at: at,
    acquired_via: via,
    rebuild_finishes_at: null,
    rebuild_cost: null,
    transit_from_city_id: null,
    transit_to_city_id: null,
    transit_arrive_at: null,
  }
  await repository.relic.update(held)
  await repository.relic.addSeen({
    player_id,
    relic_code: copy.relic_code,
    seen_at: at,
  })
  if (via !== 'admin') {
    await Factory.getObjectiveRecorder().count({
      player_id,
      counter: 'relics_obtained',
    })
  }
  Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.RelicAcquired, {
    player_id,
    copy_id: copy.id,
    relic_code: copy.relic_code,
    city_id,
    via,
  }))
  await onCopyAwakeForHolder({
    copy: held,
    at,
    acquired: true,
  })
  return held
}
