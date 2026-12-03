import { Factory } from '#adapter/factory'
import { RelicService } from '#core/relic/service'
import type { ActiveRelicEffect } from '#core/relic/type'

/**
 * Every relic effect applying to a player at `at` (slice 050 « Kinds »): passives and their drawbacks of awake copies
 * held in a city (hidden ones included: they apply before being revealed), and the duration effects of actives whose
 * row is still live. Copies in transit, reserved or dormant apply nothing.
 */
export async function loadActiveRelicEffects({
  player_id,
  at,
}: {
  player_id: string
  at: number
}): Promise<ActiveRelicEffect[]> {
  const repository = Factory.getRepository()
  const content = Factory.getRelicContent()
  // Slice 070: copies held in an occupied city have their effects suspended until the liberation.
  const occupied = new Set(await Factory.getOccupationPort().occupiedCityIds(player_id))
  const copies = (await repository.relic.listByPlayer({ player_id }))
    .filter(copy => RelicService.isActive(copy) && copy.city_id && !occupied.has(copy.city_id))
  const live = await repository.relic.listLiveEffects({
    player_id,
    at,
  })
  if (copies.length === 0 && live.length === 0) {
    return []
  }
  const known = new Set((await repository.relic.listKnowledge({ player_id })).map(entry => `${entry.relic_code}:${entry.power_id}`))
  const effects: ActiveRelicEffect[] = []

  for (const copy of copies) {
    const relic = content.by_code.get(copy.relic_code)
    if (!relic || !copy.city_id) {
      continue
    }
    for (const power of relic.powers.filter(candidate => candidate.kind === 'passive')) {
      const revealed = !power.hidden || known.has(`${relic.code}:${power.id}`)
      for (const [
        source,
        list,
      ] of [
        [
          'passive',
          power.effects,
        ],
        [
          'drawback',
          power.drawbacks ?? [],
        ],
      ] as const) {
        for (const effect of list) {
          effects.push({
            relic_code: relic.code,
            power_id: power.id,
            power_kind: power.kind,
            copy_id: copy.id,
            city_id: copy.city_id,
            revealed,
            source,
            effect,
          })
        }
      }
    }
  }

  const awake_held = new Set(copies.map(copy => copy.id))
  for (const row of live) {
    if (!awake_held.has(row.copy_id)) {
      continue
    }
    const entry = content.powers.get(row.power_id)
    if (!entry) {
      continue
    }
    for (const effect of entry.power.effects) {
      effects.push({
        relic_code: entry.relic.code,
        power_id: entry.power.id,
        power_kind: entry.power.kind,
        copy_id: row.copy_id,
        city_id: row.city_id,
        revealed: !entry.power.hidden || known.has(`${entry.relic.code}:${entry.power.id}`),
        source: 'active',
        effect,
      })
    }
  }
  return effects
}
