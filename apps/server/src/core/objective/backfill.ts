import { BOOTSTRAP_LEVEL_ONE_BUILDING_CODES } from '#core/building/constant/initial-level'
import { StoredCounterCode } from '#core/objective/counter'

/** Bump to re-run the deployment backfill on every player at the next boot. */
export const OBJECTIVE_BACKFILL_VERSION = 1

/** Players per batch of the boot backfill (one transaction per player). */
export const OBJECTIVE_BACKFILL_BATCH_SIZE = 100

type ObjectiveBackfillInput = {
  building_levels: number
  cities_owned: number
  technology_levels: number
  troops_owned: number
  defenses_owned: number
  outposts_owned: number
  trades_filled: number
  water_earned: number
  transport_reports: number
  spy_reports: number
  exploration_reports: number
  reinforcement_reports: number
}

/**
 * Non-battle counters rebuilt from what still exists (slice 052 backfill), as lower bounds: every city starts with
 * its free levels, units and defenses lost or reports purged are not counted. Battle counts are slice 054's record.
 */
export function backfillCounters(input: ObjectiveBackfillInput): Partial<Record<StoredCounterCode, number>> {
  return {
    buildings_finished: Math.max(0, input.building_levels - BOOTSTRAP_LEVEL_ONE_BUILDING_CODES.size * input.cities_owned),
    research_finished: input.technology_levels,
    troops_recruited: input.troops_owned,
    defenses_built: input.defenses_owned,
    cities_founded: Math.max(0, input.cities_owned - 1),
    outposts_founded: input.outposts_owned,
    trades_filled: input.trades_filled,
    water_earned: input.water_earned,
    transports_delivered: input.transport_reports,
    spy_missions: input.spy_reports,
    explorations_finished: input.exploration_reports,
    reinforcements_arrived: input.reinforcement_reports,
  }
}
