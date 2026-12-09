import { Factory } from '#app/factory'
import { writeOccupationReports } from '#app/command/occupation/report'
import {
  emitOccupationEnded,
  loadPlace,
  occupationAudience,
  occupationTroops,
  isCombatTroop,
} from '#app/command/occupation/shared'
import { createTripHome } from '#app/command/troop/movement/shared'
import { nearestHome } from '#app/command/troop/post/shared'
import { ProductionService } from '#app/service/production'
import { nextTroopRecruitProgressAt } from '#app/scheduling/troop-recruit'
import {
  OCCUPATION_IMMUNITY_MS,
  OCCUPATION_TICK_MS,
  type OccupationEndReason,
  type TributeStock,
} from '#core/occupation/constant'
import type { DefenseCode } from '#core/defense/constant/code'
import type { Occupation } from '#core/occupation/entity'
import {
  EMPTY_TRIBUTE,
  tributeTotal,
} from '#core/occupation/service'
import type { TroopEntity } from '#core/troop/entity'
import type { Coordinates } from '#core/world/value/coordinates'
import { scaleGameDurationMs } from '#shared/game-time-scale'

/** The tribute stock left goes back to the place's stock, up to its warehouses; the excess is lost (§6). */
async function returnTribute(occupation: Occupation): Promise<TributeStock> {
  if (tributeTotal(occupation.tribute) <= 0) {
    return { ...EMPTY_TRIBUTE }
  }
  const repository = Factory.getRepository()
  const stock = await repository.resource_stock.getByCellId({ cell_id: occupation.cell_id })
  const warehouses_capacity = occupation.location_kind === 'city'
    ? await ProductionService.getCityWarehousesCapacity({ city_id: occupation.location_id })
    : await ProductionService.getOutpostWarehousesCapacity({ player_id: occupation.owner_player_id })
  const whole = {
    plastic: Math.floor(occupation.tribute.plastic),
    mushroom: Math.floor(occupation.tribute.mushroom),
    plasma: Math.floor(occupation.tribute.plasma),
    water: Math.floor(occupation.tribute.water),
  }
  const result = stock.depositUpToCapacity({
    resource: whole,
    warehouses_capacity,
  })
  await repository.resource_stock.updateOne(result.stock)
  return result.deposited
}

/**
 * The frozen defense batch of a city starts again where it stopped (§3.1 step 5): the pending progress job is moved by
 * the time it waited and runs now.
 */
async function resumeFrozenDefenseBuild(city_id: string, at: number): Promise<void> {
  const job_queue = Factory.getJobQueue()
  const pending = await job_queue.getPendingDefenseBuildProgress({ city_id })
  if (!pending) {
    return
  }
  const waited = Math.max(0, at - pending.last_progress)
  await job_queue.cancelDefenseBuildProgress({ city_id })
  const finish_at = pending.finish_at + waited
  await job_queue.scheduleDefenseBuildProgress({
    player_id: pending.player_id,
    city_id,
    defense_code: pending.defense_code,
    remaining_count: pending.remaining_count,
    finish_at,
    started_at: pending.started_at + waited,
    last_progress: at,
    total_count: pending.total_count,
    execute_at: nextTroopRecruitProgressAt({
      finish_at,
      remaining_count: pending.remaining_count,
      now: at,
    }),
  })
}

/**
 * While its city is occupied, a defense batch makes no progress: the job moves its times by the wait and comes back
 * one occupation tick later (§3.3). Returns `true` when the batch is frozen.
 */
export async function freezeDefenseBuildIfOccupied(args: {
  player_id: string
  city_id: string
  defense_code: DefenseCode
  remaining_count: number
  finish_at: number
  started_at: number
  last_progress: number
  /** Slice 078: carried unchanged. */
  total_count?: number
  at: number
}): Promise<boolean> {
  const occupation = await Factory.getOccupationPort().openAt({
    kind: 'city',
    id: args.city_id,
  })
  if (!occupation) {
    return false
  }
  const waited = Math.max(0, args.at - args.last_progress)
  await Factory.getJobQueue().scheduleDefenseBuildProgress({
    player_id: args.player_id,
    city_id: args.city_id,
    defense_code: args.defense_code,
    remaining_count: args.remaining_count,
    finish_at: args.finish_at + waited,
    started_at: args.started_at + waited,
    last_progress: args.at,
    total_count: args.total_count,
    execute_at: args.at + scaleGameDurationMs(OCCUPATION_TICK_MS),
  })
  return true
}

/** The city's terraforming project and its relic study wait out the occupation: both end later by its length. */
async function resumeCityWork(occupation: Occupation, at: number): Promise<void> {
  const repository = Factory.getRepository()
  const job_queue = Factory.getJobQueue()
  const project = await repository.terraform.findProjectByCity(occupation.location_id)
  if (project && project.started_at < at) {
    const paused = Math.max(0, at - Math.max(project.started_at, occupation.started_at))
    if (paused > 0) {
      await repository.terraform.deleteProject(project.id)
      await repository.terraform.createProject({
        ...project,
        finish_at: project.finish_at + paused,
      })
      await job_queue.scheduleTerraformJob({
        kind: 'project-finish',
        project_id: project.id,
        execute_at: Math.max(at, project.finish_at + paused),
      })
    }
  }
  const study = await repository.relic.getStudyByCity(occupation.location_id)
  if (study && study.started_at < at) {
    const paused = Math.max(0, at - Math.max(study.started_at, occupation.started_at))
    if (paused > 0) {
      await repository.relic.deleteStudy(study.id)
      await repository.relic.createStudy({
        ...study,
        finishes_at: study.finishes_at + paused,
      })
      await job_queue.scheduleRelicJob({
        kind: 'study-finish',
        study_id: study.id,
        execute_at: Math.max(at, study.finishes_at + paused),
      })
    }
  }
}

/** A permanent outpost's improvement work paused by the occupation starts again. */
async function resumeOutpostWork(occupation: Occupation, at: number): Promise<void> {
  const repository = Factory.getRepository()
  const work = await repository.terraform.findWorkByOutpost(occupation.location_id)
  if (!work || work.status !== 'paused' || work.player_id !== occupation.owner_player_id) {
    return
  }
  const finish_at = at + (work.remaining_ms ?? 0)
  await repository.terraform.saveWork({
    ...work,
    status: 'working',
    started_at: at,
    finish_at,
    remaining_ms: null,
  })
  await Factory.getJobQueue().scheduleTerraformJob({
    kind: 'work-finish',
    work_id: work.id,
    execute_at: finish_at,
  })
}

/** Rows of one player sent home together: the nearest own city, else outpost; they stay when the player holds none. */
export async function sendRowsHome({
  player_id,
  rows,
  from,
  home,
  resources,
  at,
}: {
  player_id: string
  rows: TroopEntity[]
  from: Coordinates
  home?: Coordinates | null
  resources?: TributeStock
  at: number
}): Promise<string | null> {
  const troops = rows.filter(row => row.count > 0 && row.movement_id === null)
  if (troops.length === 0) {
    return null
  }
  const destination = home ?? await nearestHome({
    player_id,
    from,
  })
  if (!destination) {
    return null
  }
  const { movement } = await createTripHome({
    player_id,
    from,
    home: destination,
    troops,
    start_at: at,
    resources,
    schedule: 'always',
  })
  return movement.id
}

/** Sends every remaining garrison troop home, one trip per player. */
async function sendGarrisonHome(occupation: Occupation, at: number): Promise<void> {
  const { garrison } = await occupationTroops(occupation)
  const by_player = new Map<string, TroopEntity[]>()
  for (const row of garrison) {
    by_player.set(row.player_id, [
      ...(by_player.get(row.player_id) ?? []),
      row,
    ])
  }
  for (const [
    player_id,
    rows,
  ] of by_player) {
    await sendRowsHome({
      player_id,
      rows,
      from: occupation.coordinates,
      at,
    })
  }
}

/**
 * Ends an occupation (§6), in the caller's transaction: the tribute left returns to the place, the répit starts (not
 * after `replaced`), the frozen defense batch, terraforming and relic study resume, the garrison still standing goes
 * home (unless `keep_garrison`, for a takeover whose survivors were already handled), reports and events.
 */
export async function endOccupation({
  occupation,
  reason,
  at,
  battle_id = null,
  send_garrison_home = true,
}: {
  occupation: Occupation
  reason: OccupationEndReason
  at: number
  battle_id?: string | null
  send_garrison_home?: boolean
}): Promise<{ report_ids: Record<string, string>, tribute_returned: TributeStock }> {
  const repository = Factory.getRepository()
  const tribute_returned = await returnTribute(occupation)
  const ended: Occupation = {
    ...occupation,
    tribute: { ...EMPTY_TRIBUTE },
    ended_at: at,
    end_reason: reason,
  }
  await repository.occupation.save(ended)

  const ref = {
    kind: occupation.location_kind,
    id: occupation.location_id,
  }
  if (reason !== 'replaced') {
    await repository.occupation.setImmuneUntil({
      ...ref,
      until: at + OCCUPATION_IMMUNITY_MS,
    })
  }
  if (occupation.location_kind === 'city') {
    await resumeFrozenDefenseBuild(occupation.location_id, at)
    await resumeCityWork(occupation, at)
  } else {
    await resumeOutpostWork(occupation, at)
  }
  if (send_garrison_home) {
    await sendGarrisonHome(occupation, at)
  }

  // The occupier's vision of the place ends (slice 064 snapshot of what it showed).
  await Factory.getFogPort().onSettlementChanged({
    coordinates: occupation.coordinates,
    at,
    lost: {
      player_id: occupation.occupier_player_id,
      kind: occupation.location_kind,
    },
  })

  const place = await loadPlace(ref)
  const report_ids = await writeOccupationReports({
    occupation: ended,
    name: place.name,
    player_ids: [
      occupation.owner_player_id,
      occupation.occupier_player_id,
    ],
    metadata: {
      event: 'ended',
      battle_id,
      end_reason: reason,
      duration_ms: Math.max(0, at - occupation.started_at),
      tribute_hauled: occupation.tribute_hauled,
      tribute_returned,
      policy: occupation.policy,
      previous_policy: null,
    },
    at,
  })
  emitOccupationEnded({
    occupation: ended,
    name: place.name,
    reason,
    audience: await occupationAudience(occupation),
    report_ids,
  })
  return {
    report_ids,
    tribute_returned,
  }
}

/**
 * `OccupationPort.onTroopsLeft`: troops left an occupied cell (a departure, sabotage, a recall). A garrison with no
 * combat unit left ends the occupation at once (`abandoned`): its carriers go home, the tribute returns (§3.2).
 */
export async function checkAbandoned({
  cell_id,
  at,
}: {
  cell_id: string
  player_id?: string
  at: number
}): Promise<boolean> {
  const repository = Factory.getRepository()
  const open = await repository.occupation.findOpenOnCell(cell_id)
  if (!open) {
    return false
  }
  const occupation = await repository.occupation.findByIdForUpdate(open.id)
  if (!occupation || occupation.ended_at !== null) {
    return false
  }
  const { garrison } = await occupationTroops(occupation)
  if (garrison.some(isCombatTroop)) {
    return false
  }
  await endOccupation({
    occupation,
    reason: 'abandoned',
    at,
  })
  return true
}
