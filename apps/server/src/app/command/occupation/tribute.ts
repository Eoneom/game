import { Factory } from '#adapter/factory'
import { emitOccupationUpdated } from '#app/command/occupation/shared'
import type { SettlementRef } from '#app/port/repository/occupation'
import {
  addTribute,
  EMPTY_TRIBUTE,
  isTributeFull,
  splitTribute,
  tributeCap,
} from '#core/occupation/service'
import type { Resource } from '#shared/resource'

/**
 * §4.1, at a gathering tick of an occupied place: the policy share of what was produced (`produced`, what reached the
 * stock this tick) goes to the occupation's tribute stock, up to 24 h of tribute; beyond the cap it stays in the place.
 * Energy is not a stock and is never taxed. Returns what the stock gives up. The occupier hears once when it is full.
 */
export async function collectTribute({
  place,
  produced,
  earnings_per_second,
}: {
  place: SettlementRef
  produced: Resource
  earnings_per_second: Resource
  at: number
}): Promise<Resource> {
  const repository = Factory.getRepository()
  const occupation = await repository.occupation.findOpenAt(place)
  if (!occupation) {
    return { ...EMPTY_TRIBUTE }
  }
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
    return { ...EMPTY_TRIBUTE }
  }
  const was_full = isTributeFull({
    tribute: occupation.tribute,
    cap,
  })
  const tribute = addTribute(occupation.tribute, taken)
  const saved = {
    ...occupation,
    tribute,
  }
  await repository.occupation.save(saved)
  if (!was_full && isTributeFull({
    tribute,
    cap,
  })) {
    // §9 INFO: the occupier must haul.
    emitOccupationUpdated({
      occupation: saved,
      name: null,
      resistance: saved.resistance,
      coverage: null,
      tribute,
      alert: 'tribute_full',
      to: [ occupation.occupier_player_id ],
    })
  }
  return taken
}
