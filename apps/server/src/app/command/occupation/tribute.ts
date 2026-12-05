import { Factory } from '#adapter/factory'
import { emitOccupationUpdated } from '#app/command/occupation/shared'
import type { TributeEntry } from '#app/port/occupation'
import {
  addTribute,
  isTributeFull,
  splitTribute,
  tributeCap,
} from '#core/occupation/service'
import type { Resource } from '#shared/resource'

/**
 * §4.1, at a gathering pulse, for every occupied place that produced: the policy share of what was produced
 * (`produced`, what reached the stock this pulse) goes to the occupation's tribute stock, up to 24 h of tribute; beyond
 * the cap it stays in the place. Energy is not a stock and is never taxed. Every changed tribute is written in one query
 * (slice 072). Returns what each stock gives up, by occupation id; places that give nothing are left out. The occupier
 * hears once when a tribute is full.
 */
export async function collectTributes({ entries }: { entries: TributeEntry[], at: number }): Promise<Map<string, Resource>> {
  const taken_by_occupation = new Map<string, Resource>()
  const saved: { id: string, tribute: Resource }[] = []
  const filled: TributeEntry['occupation'][] = []
  for (const {
    occupation,
    produced,
    earnings_per_second,
  } of entries) {
    const cap = tributeCap({
      earnings_per_second,
      policy: occupation.policy,
    })
    const taken = splitTribute({
      produced,
      tribute: occupation.tribute,
      cap,
      policy: occupation.policy,
    })
    if (taken.plastic + taken.mushroom + taken.plasma + taken.water <= 0) {
      continue
    }
    const was_full = isTributeFull({
      tribute: occupation.tribute,
      cap,
    })
    const tribute = addTribute(occupation.tribute, taken)
    taken_by_occupation.set(occupation.id, taken)
    saved.push({
      id: occupation.id,
      tribute,
    })
    if (!was_full && isTributeFull({
      tribute,
      cap,
    })) {
      filled.push({
        ...occupation,
        tribute,
      })
    }
  }
  if (saved.length > 0) {
    await Factory.getRepository().occupation.saveTributes(saved)
  }
  for (const occupation of filled) {
    // §9 INFO: the occupier must haul.
    emitOccupationUpdated({
      occupation,
      name: null,
      resistance: occupation.resistance,
      coverage: null,
      tribute: occupation.tribute,
      alert: 'tribute_full',
      to: [ occupation.occupier_player_id ],
    })
  }
  return taken_by_occupation
}
