/**
 * Waiting queues (building upgrades, research, recruitment, fortification) are read back ordered by `created_at`: that
 * column doubles as the order key. Reordering hands the existing keys out again in the new order, so a row enqueued
 * later still lands at the end and nothing else that reads the queue has to change.
 */
interface QueueOrderItem {
  id: string
  created_at: number
}

interface QueueOrderChange<T extends QueueOrderItem> {
  item: T
  created_at: number
}

/**
 * Plans a reorder of the waiting rows `current` (any order) into `ordered_ids`.
 *
 * - `ordered_ids` must be exactly the ids of `current`, each once: otherwise `errors.mismatch` (stale client, or an
 *   id that is not waiting, such as the active item).
 * - With `group_of`, rows of the same group keep their relative order (two upgrades of one building: level 3→4 before
 *   4→5): otherwise `errors.order`.
 *
 * Returns only the rows whose key changes.
 */
export function planQueueOrder<T extends QueueOrderItem>({
  current,
  ordered_ids,
  group_of,
  errors,
}: {
  current: T[]
  ordered_ids: string[]
  group_of?: (item: T) => string
  errors: { mismatch: string, order?: string }
}): QueueOrderChange<T>[] {
  const by_id = new Map(current.map(item => [
    item.id,
    item
  ]))
  const unique_ids = new Set(ordered_ids)
  if (
    ordered_ids.length !== current.length ||
    unique_ids.size !== ordered_ids.length ||
    ordered_ids.some(item_id => !by_id.has(item_id))
  ) {
    throw new Error(errors.mismatch)
  }

  const sorted = [ ...current ].sort((a, b) => a.created_at - b.created_at)
  const ordered = ordered_ids.map(item_id => by_id.get(item_id) as T)

  if (group_of) {
    const groupSequence = (items: T[]): Map<string, string[]> => {
      const groups = new Map<string, string[]>()
      for (const item of items) {
        const key = group_of(item)
        groups.set(key, [
          ...(groups.get(key) ?? []),
          item.id
        ])
      }
      return groups
    }
    const before = groupSequence(sorted)
    const after = groupSequence(ordered)
    for (const [
      key,
      ids
    ] of before) {
      if ((after.get(key) ?? []).join(',') !== ids.join(',')) {
        throw new Error(errors.order ?? errors.mismatch)
      }
    }
  }

  // Strictly increasing keys, so two rows enqueued in the same millisecond still read back in the chosen order.
  const keys: number[] = []
  for (const item of sorted) {
    const previous = keys[keys.length - 1]
    keys.push(previous !== undefined && item.created_at <= previous ? previous + 1 : item.created_at)
  }

  return ordered
    .map((item, index) => ({
      item,
      created_at: keys[index]
    }))
    .filter(change => change.item.created_at !== change.created_at)
}
