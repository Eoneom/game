import { Factory } from '#adapter/factory'
import type {
  RelicCopyView,
  RelicPowerView,
} from '@eoneom/api-client/src/endpoints/relic/shared'
import type { RelicDefinition } from '#content/relics/schema'
import { RELIC_TRANSFER_COOLDOWN_S } from '#core/relic/constant/rules'
import {
  relicEffectText,
  type RelicTextNames,
} from '#core/relic/format'
import { RelicService } from '#core/relic/service'
import type {
  RelicCopyRecord,
  RelicEffectRecord,
  RelicStudyRecord,
} from '#core/relic/type'
import type { Coordinates } from '#core/world/value/coordinates'

/** Names the effect texts need: site types (exploration content) and relics. */
const relicTextNames = (): RelicTextNames => ({
  siteType: code => Factory.getExplorationContent().site_types.get(code)?.name ?? code,
  relic: code => Factory.getRelicContent().by_code.get(code)?.name ?? code,
})

/** The powers of a relic as the viewer knows them: unrevealed hidden powers show « ??? » and their hint. */
export const buildPowerViews = (relic: RelicDefinition, known: ReadonlySet<string>): RelicPowerView[] => {
  const names = relicTextNames()
  return relic.powers.map(power => {
    const revealed = RelicService.isRevealed(power, known)
    const trigger = power.world?.trigger
    return {
      id: power.id,
      kind: power.kind,
      revealed,
      name: revealed ? power.name : null,
      description: revealed ? power.description : null,
      hint: revealed ? null : power.hint ?? null,
      effects_text: revealed ? power.effects.map(effect => relicEffectText(effect, names)) : [],
      drawbacks_text: revealed ? (power.drawbacks ?? []).map(effect => relicEffectText(effect, names)) : [],
      active: power.active
        ? {
          cost: { ...(power.active.cost ?? {}) },
          duration_s: power.active.duration_s ?? null,
          cooldown_s: power.active.cooldown_s,
          target: power.active.target,
        }
        : null,
      world: power.world
        ? {
          trigger: typeof trigger === 'object' ? 'held_for' : trigger ?? 'on_acquire',
          held_for_s: typeof trigger === 'object' ? trigger.held_for_s : null,
          cooldown_s: power.world.cooldown_s ?? null,
        }
        : null,
    }
  })
}

/** Power ids of one relic the player knows (`relic_knowledge`). */
export const knownPowers = (knowledge: { relic_code: string, power_id: string }[], relic_code: string): Set<string> => new Set(knowledge
  .filter(entry => entry.relic_code === relic_code)
  .map(entry => entry.power_id))

interface CopyViewContext {
  knowledge: { relic_code: string, power_id: string }[]
  live_effects: RelicEffectRecord[]
  studies: RelicStudyRecord[]
  cities: Map<string, { id: string, name: string, coordinates: Coordinates }>
  at: number
}

/** One of the viewer's copies (`RelicCopyView`). */
export const buildCopyView = (copy: RelicCopyRecord, context: CopyViewContext): RelicCopyView | null => {
  const relic = Factory.getRelicContent().by_code.get(copy.relic_code)
  const city_id = copy.state === 'in_transit' ? copy.transit_to_city_id : copy.city_id
  const city = city_id ? context.cities.get(city_id) : undefined
  if (!relic || copy.state === 'unclaimed' || !city) {
    return null
  }
  const cooldowns = Object.fromEntries(Object.entries(copy.cooldowns).filter(([
    , until
  ]) => until > context.at))
  const until = Object.values(cooldowns)
  const study = context.studies.find(candidate => candidate.copy_id === copy.id)
  return {
    id: copy.id,
    relic_code: copy.relic_code,
    relic_name: relic.name,
    copy_index: copy.copy_index,
    state: copy.state,
    dormant: copy.dormant,
    city,
    acquired_at: copy.acquired_at,
    acquired_via: copy.acquired_via,
    cooldown_until: until.length > 0 ? Math.max(...until) : null,
    cooldowns,
    transfer_available_at: copy.last_transfer_at !== null
      ? Math.max(context.at, copy.last_transfer_at + RelicService.scaledMs(RELIC_TRANSFER_COOLDOWN_S))
      : null,
    transit: copy.state === 'in_transit' && copy.transit_to_city_id && copy.transit_arrive_at
      ? {
        from_city_id: copy.transit_from_city_id,
        to_city_id: copy.transit_to_city_id,
        arrive_at: copy.transit_arrive_at,
      }
      : null,
    rebuild_finishes_at: copy.state === 'reserved' ? copy.rebuild_finishes_at : null,
    active_effects: context.live_effects
      .filter(effect => effect.copy_id === copy.id)
      .map(effect => ({
        power_id: effect.power_id,
        ends_at: effect.ends_at,
        target: effect.target,
      })),
    study: study
      ? {
        finishes_at: study.finishes_at,
        kind: study.kind,
      }
      : null,
    powers: buildPowerViews(relic, knownPowers(context.knowledge, copy.relic_code)),
  }
}
