/**
 * Reordering the waiting rows of a queue (building upgrades, research, recruitment, fortification). The active item
 * is never part of these lists. The server applies the same rules; these helpers keep the controls and the optimistic
 * cache update in line with it.
 */

/** `ids` with the entry at `from` moved to `to` (indices in the list before the move). */
export const moveId = (ids: string[], from: number, to: number): string[] => {
  const next = [ ...ids ]
  const [ moved ] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}

/**
 * Whether the row at `from` may land at `to`. With `groupOf`, a row never passes another row of the same group: two
 * upgrades of one building stay in order (level 3→4 before 4→5).
 */
export const isMoveAllowed = <T>(
  items: T[],
  from: number,
  to: number,
  groupOf?: (item: T) => string
): boolean => {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) {
    return false
  }
  if (!groupOf) {
    return true
  }
  const group = groupOf(items[from])
  const [ low, high ] = from < to ? [ from + 1, to ] : [ to, from - 1 ]
  for (let index = low; index <= high; index++) {
    if (groupOf(items[index]) === group) {
      return false
    }
  }
  return true
}

/** `items` in the order of `ids`; unchanged when `ids` is not exactly the set of item ids (stale cache). */
export const applyOrder = <T extends { id: string }>(items: T[], ids: string[]): T[] => {
  const byId = new Map(items.map(item => [ item.id, item ]))
  if (ids.length !== items.length || new Set(ids).size !== ids.length || ids.some(id => !byId.has(id))) {
    return items
  }
  return ids.map(id => byId.get(id) as T)
}

interface ScheduledItem {
  start_at: number
  finish_at: number
  duration_seconds: number
}

/**
 * Chains the waiting rows again after a move: the first one starts when the old first one did, each next one when
 * the previous one finishes. Durations do not change with the order (a level keeps its place among its building's).
 */
export const rechainSchedule = <T extends ScheduledItem>(items: T[]): T[] => {
  if (items.length === 0) {
    return items
  }
  let cursor = Math.min(...items.map(item => item.start_at))
  return items.map(item => {
    const start_at = cursor
    const finish_at = cursor + item.duration_seconds * 1000
    cursor = finish_at
    return {
      ...item,
      start_at,
      finish_at
    }
  })
}
