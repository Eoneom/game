import { hasRelicClue } from '#app/query/journal/relic-clue'
import { needsRelicClue } from '#core/building/discovery'
import type { BuildingCode } from '#core/building/constant/code'

/**
 * Marks the Reliquaire `undiscovered` (slice 050 « Discovery ») while it is not built, under way nor queued in this
 * city and the player has no relic clue (slice 059): the web does not list it. Other entries are left as they are.
 */
export async function withRelicDiscovery<T extends { code: BuildingCode, level: number }>({
  player_id,
  entries,
  upgrade_queue,
}: {
  player_id: string
  entries: T[]
  upgrade_queue: { building_code: BuildingCode }[]
}): Promise<(T & { undiscovered?: true })[]> {
  const hidden = (entry: T) => needsRelicClue(entry)
    && !('upgrade_at' in entry)
    && !upgrade_queue.some(item => item.building_code === entry.code)
  if (!entries.some(hidden) || await hasRelicClue({ player_id })) {
    return entries
  }
  return entries.map(entry => hidden(entry) ? {
    ...entry,
    undiscovered: true as const,
  } : entry)
}
