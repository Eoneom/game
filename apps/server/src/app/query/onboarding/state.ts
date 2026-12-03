import { Factory } from '#adapter/factory'
import { ObjectiveStateQuery } from '#app/query/objective/state'
import { BuildingCode } from '#core/building/constant/code'
import type { StateMetric } from '#core/objective/condition'
import type { CounterCode } from '#core/objective/counter'
import type { DockEntryCode } from '#core/onboarding/constant'
import {
  DockState,
  dockSources,
  EMPTY_DOCK_STATE,
  guidePosition
} from '#core/onboarding/service'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopRole } from '#core/troop/constant/role'

const DOCK_BUILDINGS = [
  BuildingCode.RESEARCH_LAB,
  BuildingCode.CLONING_FACTORY,
  BuildingCode.CITY_WALL,
  BuildingCode.TRADING_POST,
]

/**
 * Reads what the conditions of `entries` need (slice 066 §7): building, technology and troop levels, guild, alliance
 * and battle record through the objective state reads of slice 052, the Guide position, and the small counts in one
 * query. A source no remaining condition needs is not read.
 */
export async function loadDockState({
  player_id,
  entries,
  created_at,
  at,
}: {
  player_id: string
  entries: readonly DockEntryCode[]
  created_at: number
  at: number
}): Promise<DockState> {
  const sources = dockSources(entries)
  const repository = Factory.getRepository()
  const state: DockState = {
    ...EMPTY_DOCK_STATE,
    building_levels: {},
    technology_levels: {},
  }
  if (sources.size === 0) {
    return state
  }

  const metrics: StateMetric[] = []
  const counters: CounterCode[] = []
  if (sources.has('buildings')) metrics.push(...DOCK_BUILDINGS.map(code => `building_level:${code}` as StateMetric))
  if (sources.has('technologies')) metrics.push(`technology_level:${TechnologyCode.ARCHITECTURE}`)
  if (sources.has('troops')) metrics.push(...Object.values(TroopRole).map(role => `troops_owned:${role}` as StateMetric))
  if (sources.has('guild')) metrics.push('in_guild')
  if (sources.has('alliance')) metrics.push('in_alliance')
  if (sources.has('battles')) counters.push('battles_fought')

  const [
    values,
    guide_rows,
    counts,
    world_entries,
  ] = await Promise.all([
    metrics.length > 0 || counters.length > 0
      ? new ObjectiveStateQuery().load({
        player_id,
        counters,
        metrics,
      })
      : null,
    sources.has('guide')
      ? repository.player_objective.listByPlayer({
        player_id,
        kinds: [ 'guide' ],
      })
      : null,
    sources.has('counts')
      ? repository.onboarding.readDockCounts({
        player_id,
        since: created_at,
        at,
      })
      : null,
    sources.has('world_entries') ? repository.journal.listWorldEntries() : null,
  ])

  if (values) {
    for (const code of DOCK_BUILDINGS) {
      state.building_levels[code] = values.metrics[`building_level:${code}` as StateMetric] ?? 0
    }
    state.technology_levels[TechnologyCode.ARCHITECTURE] = values.metrics[`technology_level:${TechnologyCode.ARCHITECTURE}`] ?? 0
    state.units_owned = Object.values(TroopRole).reduce((total, role) => total + (values.metrics[`troops_owned:${role}`] ?? 0), 0)
    state.in_guild = (values.metrics.in_guild ?? 0) > 0
    state.in_alliance = (values.metrics.in_alliance ?? 0) > 0
    state.battles_fought = values.counters.battles_fought ?? 0
  }
  if (guide_rows) {
    state.guide = guidePosition(guide_rows)
  }
  if (counts) {
    state.defenses_owned = counts.defenses_owned
    state.movements_in_progress = counts.movements_in_progress
    state.reports = counts.reports
    state.letters_received = counts.letters_received
    state.journal_fragments = counts.journal_fragments
    state.exchange_orders = counts.exchange_orders
    state.alliance_invitations = counts.alliance_invitations
    state.world_event_now = counts.world_events_now > 0
    state.world_event_ended = counts.world_events_ended > 0
  }
  if (world_entries) {
    // Same rule as the Journal (slice 059): only entries the content still defines.
    const content = Factory.getExplorationContent()
    state.journal_world_entries = world_entries.filter(entry => content.world_entries.has(entry.entry_code)).length
  }
  return state
}
