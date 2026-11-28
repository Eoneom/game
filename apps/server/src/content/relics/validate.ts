import type { ExplorationContent } from '#content/exploration/index'
import { typographyProblems } from '#content/exploration/validate'
import type { RelicContent } from '#content/relics/index'
import type {
  RelicDefinition,
  RelicEffect,
} from '#content/relics/schema'
import { RELIC_CODES } from '#core/journal/constant/arc'
import { RELIC_WORLD_TRIGGER_MIN_HELD_S } from '#core/relic/constant/rules'
import { SITE_TYPE_CODES } from '#core/site/constant/type'

/** Length limits of slice 051 for relic texts (characters). */
const RELIC_TEXT_LIMITS = {
  name: 50,
  flavour: 400,
  power_name: 40,
  power_description: 200,
  power_hint: 160,
  announce: 160,
} as const

type Bounds = readonly [number, number]

/** Numeric bounds of slice 050's effect table. */
const EFFECT_BOUNDS: Partial<Record<RelicEffect['kind'], Bounds>> = {
  production_multiplier: [
    0.5,
    1.5,
  ],
  energy_consumption_multiplier: [
    0.8,
    1.3,
  ],
  combat_attack_multiplier: [
    0.8,
    1.3,
  ],
  combat_life_multiplier: [
    0.8,
    1.3,
  ],
  defense_life_multiplier: [
    1,
    1.3,
  ],
  movement_speed_multiplier: [
    0.8,
    1.4,
  ],
  carrier_capacity_multiplier: [
    1,
    1.3,
  ],
  detection_bonus: [
    1,
    2,
  ],
  loot_shelter_multiplier: [
    1,
    2,
  ],
  theft_chance_delta: [
    -0.3,
    0.3,
  ],
  expedition_reward_multiplier: [
    1,
    1.5,
  ],
  system_aggression: [
    0,
    1000,
  ],
  grant_resources: [
    1,
    6,
  ],
  troop_toll: [
    0.01,
    0.2,
  ],
  reveal_area: [
    1,
    8,
  ],
  spawn_sites: [
    1,
    5,
  ],
}

/** Effects that only make sense once (actives without duration, world powers). */
const INSTANT_EFFECTS = new Set<RelicEffect['kind']>([
  'grant_resources',
  'troop_toll',
  'reveal_area',
  'spawn_sites',
  'awaken_relic',
  'trigger_world_event',
])

const WORLD_ONLY_EFFECTS = new Set<RelicEffect['kind']>([
  'awaken_relic',
  'trigger_world_event',
])

const numberOf = (effect: RelicEffect): number | null => {
  switch (effect.kind) {
  case 'detection_bonus':
    return effect.levels
  case 'system_aggression':
    return effect.score
  case 'grant_resources':
    return effect.production_hours
  case 'troop_toll':
    return effect.ratio
  case 'reveal_area':
    return effect.radius
  case 'spawn_sites':
    return effect.count
  case 'conceal_outgoing_attacks':
  case 'awaken_relic':
  case 'trigger_world_event':
    return null
  default:
    return effect.value
  }
}

/** The quoted part of a hint (between « » or “ ”), or the whole hint. */
const quotedPart = (hint: string): string => {
  const match = /«[\s\u00a0\u202f]*(.+?)[\s\u00a0\u202f]*»/.exec(hint) ?? /“(.+?)”/.exec(hint)
  return (match?.[1] ?? hint).replace(/[\u00a0\u202f]/g, ' ')
}

const normalise = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ')

/**
 * Checks of slice 050 « Definition (content) » on a relic pack against an exploration pack: ids, numbers in the bounds
 * of the effect table, one chain per relic with the same acquisition, hints quoted from a chain fragment the player can
 * own before the relic, awakened relics that start dormant, `held_for_s` ≥ 1 h, texts and typography.
 */
export const validateRelicContent = (relics: RelicContent, exploration: ExplorationContent): string[] => {
  const problems: string[] = []
  const report = (where: string, problem: string) => problems.push(`${where}: ${problem}`)
  const checkText = (where: string, text: string | undefined, max: number, required = true) => {
    if (text === undefined) {
      if (required) {
        report(where, 'missing text')
      }
      return
    }
    if (text.length > max) {
      report(where, `text longer than ${max} (${text.length})`)
    }
    for (const problem of typographyProblems(text)) {
      report(where, problem)
    }
  }
  const power_ids = new Set<string>()
  const chains_used = new Set<string>()

  for (const relic of relics.relics) {
    if (!(RELIC_CODES as readonly string[]).includes(relic.code)) {
      report(relic.code, 'unknown relic code')
    }
    checkText(`${relic.code}.name`, relic.name, RELIC_TEXT_LIMITS.name)
    checkText(`${relic.code}.flavour`, relic.flavour, RELIC_TEXT_LIMITS.flavour)
    if (chains_used.has(relic.chain)) {
      report(relic.code, `chain ${relic.chain} used twice`)
    }
    chains_used.add(relic.chain)
    const chain = exploration.chains.get(relic.chain)
    if (exploration.chains.size > 0) {
      if (!chain) {
        report(relic.code, `unknown chain ${relic.chain}`)
      } else if (chain.relic !== relic.code || chain.acquisition !== relic.acquisition) {
        report(relic.code, 'the chain must lead to this relic with the same acquisition')
      }
    }
    if (relic.acquisition === 'rebuild') {
      const cost = relic.rebuild?.cost
      if (!relic.rebuild || !cost || [
        cost.plastic,
        cost.mushroom,
        cost.plasma,
        cost.water,
      ].some(value => !Number.isInteger(value) || value < 0) || relic.rebuild.duration_s <= 0) {
        report(relic.code, 'a rebuild relic needs a rebuild cost and duration')
      }
    } else if (relic.rebuild) {
      report(relic.code, 'an excavation relic has no rebuild cost')
    }
    if (relic.powers.length < 2 || relic.powers.length > 4) {
      report(relic.code, '2–4 powers')
    }

    for (const power of relic.powers) {
      const where = `${relic.code}.${power.id}`
      if (power_ids.has(power.id)) {
        report(where, 'duplicate power id')
      }
      power_ids.add(power.id)
      checkText(`${where}.name`, power.name, RELIC_TEXT_LIMITS.power_name)
      checkText(`${where}.description`, power.description, RELIC_TEXT_LIMITS.power_description)
      checkText(`${where}.hint`, power.hint, RELIC_TEXT_LIMITS.power_hint, power.hidden)
      if (power.effects.length === 0) {
        report(where, 'a power needs at least one effect')
      }
      if (power.kind === 'active' && !power.active) {
        report(where, 'an active power needs its active settings')
      }
      if (power.kind !== 'active' && power.active) {
        report(where, 'only active powers have active settings')
      }
      if (power.kind === 'world' && !power.world) {
        report(where, 'a world power needs its trigger')
      }
      if (power.active && (power.active.cooldown_s <= 0 || (power.active.duration_s !== undefined && power.active.duration_s <= 0))) {
        report(where, 'invalid cooldown or duration')
      }
      if (power.world) {
        checkText(`${where}.announce`, power.world.announce, RELIC_TEXT_LIMITS.announce, false)
        const trigger = power.world.trigger
        if (typeof trigger === 'object' && trigger.held_for_s < RELIC_WORLD_TRIGGER_MIN_HELD_S) {
          report(where, 'held_for_s must be at least one hour')
        }
        if (trigger === 'on_activate' && !(power.world.cooldown_s && power.world.cooldown_s > 0)) {
          report(where, 'an on_activate world power needs a cooldown')
        }
      }
      if (power.hidden && power.hint) {
        checkHint(report, where, relic, power.hint, exploration)
      }

      for (const effect of [
        ...power.effects,
        ...(power.drawbacks ?? []),
      ]) {
        const bounds = EFFECT_BOUNDS[effect.kind]
        const value = numberOf(effect)
        if (bounds && value !== null && (value < bounds[0] || value > bounds[1])) {
          report(where, `${effect.kind} ${value} outside [${bounds[0]}, ${bounds[1]}]`)
        }
        if (WORLD_ONLY_EFFECTS.has(effect.kind) && power.kind !== 'world') {
          report(where, `${effect.kind} only in world powers`)
        }
        if (power.kind === 'passive' && INSTANT_EFFECTS.has(effect.kind)) {
          report(where, `${effect.kind} is instant and cannot be passive`)
        }
        if (effect.kind === 'conceal_outgoing_attacks' && !(power.kind === 'active' && power.active?.duration_s)) {
          report(where, 'conceal_outgoing_attacks only in an active with a duration')
        }
        if (effect.kind === 'spawn_sites') {
          if (!(SITE_TYPE_CODES as readonly string[]).includes(effect.type)) {
            report(where, `unknown site type ${effect.type}`)
          }
          if (effect.radius < 1 || effect.radius > 12) {
            report(where, 'spawn_sites radius in 1–12')
          }
        }
        if (effect.kind === 'awaken_relic') {
          const target = relics.by_code.get(effect.relic)
          if (!target || !target.starts_dormant) {
            report(where, `awaken_relic target ${effect.relic} must start dormant`)
          }
        }
      }
    }
  }

  return problems
}

/** The hint quotes a fragment of the relic's chain flagged with `relic_hint`, owned before the relic. */
function checkHint(
  report: (where: string, problem: string) => void,
  where: string,
  relic: RelicDefinition,
  hint: string,
  exploration: ExplorationContent
): void {
  const chain = exploration.chains.get(relic.chain)
  if (!chain) {
    return
  }
  const quote = quotedPart(hint)
  const last_step = Math.max(...chain.steps.map(step => step.step))
  const source = chain.steps
    .filter(step => step.step < last_step || relic.acquisition === 'rebuild')
    .map(step => exploration.fragments.get(step.fragment_id))
    .find(fragment => fragment?.relic_hint === relic.code && normalise(fragment.text).includes(quote))
  if (!source) {
    report(where, `the hint « ${quote} » must be quoted from a chain fragment with relic_hint, before the relic`)
  }
}
