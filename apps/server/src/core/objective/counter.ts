/**
 * Counters (slice 052): per-player cumulative totals of game facts, the input of Objectives and Achievements.
 * Relative imports only: re-exported by the API client.
 */

/** Counters stored in `player_counter`, incremented by `ObjectiveRecorder.count` in the transaction of the fact. */
export const STORED_COUNTER_CODES = [
  'buildings_finished',
  'research_finished',
  'troops_recruited',
  'defenses_built',
  'explorations_finished',
  'outposts_founded',
  'cities_founded',
  'transports_delivered',
  'resources_transported',
  'spy_missions',
  'reinforcements_arrived',
  'trades_filled',
  'water_earned',
  'wreckage_collected',
  'sites_explored',
  'site_events_resolved',
  'fragments_found',
  'story_chains_completed',
  'relics_obtained',
  'relic_powers_used',
  'horde_waves_repelled',
  'world_events_participated',
  'caravan_sales',
  'daily_tasks_claimed',
  'weekly_tasks_claimed',
  // Slice 056: guild board jobs delivered as a member and posted as a requester.
  'guild_jobs_delivered',
  'guild_jobs_posted',
  // Slice 064: cells newly Cartographié (never from an alliance copy), hops from a reconnaissance, first contacts.
  'cells_mapped',
  'reconnaissance_hops',
  'first_contacts',
  // Slice 065: the largest territory the player held (claimed cells), raised to the current size, never lowered.
  'territory_peak',
  // Slice 068: field encounters won as the post side (interception or ambush).
  'field_encounters_won',
  // Slice 070: revolts and liberation attacks won as the owner or a helper.
  'liberations',
  // Slice 076: Ensemencements launched.
  'clearings_launched',
] as const

export type StoredCounterCode = typeof STORED_COUNTER_CODES[number]

/** Battle counts read from the battle record of slice 054 (`BattleRecordPort`), never stored here. */
export const BATTLE_COUNTER_CODES = [
  'attacks_won',
  'attacks_lost',
  'attacks_drawn',
  'defenses_held',
  'defenses_lost',
  'units_destroyed',
  'units_lost',
  'loot_taken',
  'occupations',
  'battles_fought',
] as const

export type BattleCounterCode = typeof BATTLE_COUNTER_CODES[number]

export type CounterCode = StoredCounterCode | BattleCounterCode

/** Technical `player_counter` rows (`meta:evaluation` lock, `meta:backfill_version`), never shown. */
export const META_EVALUATION_COUNTER = 'meta:evaluation'
export const META_BACKFILL_VERSION_COUNTER = 'meta:backfill_version'

export const isBattleCounter = (code: string): code is BattleCounterCode => (BATTLE_COUNTER_CODES as readonly string[]).includes(code)

export const isStoredCounter = (code: string): code is StoredCounterCode => (STORED_COUNTER_CODES as readonly string[]).includes(code)

/** The battle record fields a battle counter reads (`battles_fought` is derived). */
type BattleRecordCounterValues = {
  attacks_won: number
  attacks_lost: number
  attacks_drawn: number
  defenses_held: number
  defenses_lost: number
  units_destroyed: number
  units_lost: number
  loot_taken: number
  occupations: number
}

/** Value of a battle counter in a battle record; `battles_fought` = attacks won + lost + drawn + defenses held + lost. */
export function battleCounterValue(record: BattleRecordCounterValues, code: BattleCounterCode): number {
  if (code === 'battles_fought') {
    return record.attacks_won + record.attacks_lost + record.attacks_drawn + record.defenses_held + record.defenses_lost
  }
  return record[code]
}

/** The objective deltas of one battle record delta (positive ones only, `battles_fought` derived). */
export function battleObjectiveDeltas(record: BattleRecordCounterValues): { counter: BattleCounterCode, delta: number }[] {
  return BATTLE_COUNTER_CODES
    .map(counter => ({
      counter,
      delta: battleCounterValue(record, counter),
    }))
    .filter(entry => entry.delta > 0)
}
