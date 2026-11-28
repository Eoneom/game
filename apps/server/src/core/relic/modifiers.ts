import type {
  RelicEffect,
  RelicResource,
} from '#content/relics/schema'
import type { FactionCode } from '#core/faction/constant/code'
import type { RelicCode } from '#core/journal/constant/arc'
import type { ActiveRelicEffect } from '#core/relic/type'
import type { Resource } from '#shared/resource'

/**
 * Folds the active relic effects of a player into the multipliers each hook needs (slice 050 « Effect vocabulary and
 * hooks »). Multipliers stack multiplicatively; `city` scope effects apply to their holding city only.
 */

type Of<K extends RelicEffect['kind']> = Extract<RelicEffect, { kind: K }>

const effectsOf = <K extends RelicEffect['kind']>(effects: ActiveRelicEffect[], kind: K): (ActiveRelicEffect & { effect: Of<K> })[] => effects
  .filter((entry): entry is ActiveRelicEffect & { effect: Of<K> } => entry.effect.kind === kind)

const product = (values: number[]): number => values.reduce((acc, value) => acc * value, 1)

const RESOURCES: RelicResource[] = [
  'plastic',
  'mushroom',
  'plasma',
  'water',
]

/** One « Relique » line of a production breakdown. */
export interface RelicProductionLine {
  relic_code: RelicCode
  power_id: string
  resource: RelicResource
  multiplier: number
  /** `false`: the holder has not revealed the power (« Influence inconnue »). */
  revealed: boolean
}

export class RelicModifiers {
  /** Production multipliers of a city: its own `city` effects and every `player` effect. */
  static production(effects: ActiveRelicEffect[], city_id: string): Resource {
    const lines = this.productionLines(effects, city_id)
    const result = {
      plastic: 1,
      mushroom: 1,
      plasma: 1,
      water: 1,
    }
    for (const resource of RESOURCES) {
      result[resource] = product(lines.filter(line => line.resource === resource).map(line => line.multiplier))
    }
    return result
  }

  static productionLines(effects: ActiveRelicEffect[], city_id: string): RelicProductionLine[] {
    return effectsOf(effects, 'production_multiplier')
      .filter(entry => entry.effect.scope === 'player' || entry.city_id === city_id)
      .map(entry => ({
        relic_code: entry.relic_code,
        power_id: entry.power_id,
        resource: entry.effect.resource,
        multiplier: entry.effect.value,
        revealed: entry.revealed,
      }))
  }

  static energyConsumption(effects: ActiveRelicEffect[], city_id: string): number {
    return product(effectsOf(effects, 'energy_consumption_multiplier')
      .filter(entry => entry.city_id === city_id)
      .map(entry => entry.effect.value))
  }

  /** Attack / life multipliers for `combat`-role troops of an attack leaving `origin_city_id` (or from anywhere). */
  static attackerCombat(effects: ActiveRelicEffect[], origin_city_id: string | null): { attack: number, life: number } {
    const applies = (entry: ActiveRelicEffect & { effect: Of<'combat_attack_multiplier'> | Of<'combat_life_multiplier'> }) => entry.effect.when === 'always'
      || (entry.effect.when === 'attacking_from_city' && origin_city_id !== null && entry.city_id === origin_city_id)
    return {
      attack: product(effectsOf(effects, 'combat_attack_multiplier').filter(applies).map(entry => entry.effect.value)),
      life: product(effectsOf(effects, 'combat_life_multiplier').filter(applies).map(entry => entry.effect.value)),
    }
  }

  /** Attack / life multipliers of the defender's own stacks when `city_id` (or a non-city target) is attacked. */
  static defenderCombat(effects: ActiveRelicEffect[], city_id: string | null): { attack: number, life: number } {
    const applies = (entry: ActiveRelicEffect & { effect: Of<'combat_attack_multiplier'> | Of<'combat_life_multiplier'> }) => entry.effect.when === 'always'
      || (entry.effect.when === 'defending_city' && city_id !== null && entry.city_id === city_id)
    return {
      attack: product(effectsOf(effects, 'combat_attack_multiplier').filter(applies).map(entry => entry.effect.value)),
      life: product(effectsOf(effects, 'combat_life_multiplier').filter(applies).map(entry => entry.effect.value)),
    }
  }

  /** `always` combat multipliers only: a reinforcement owner's own stacks in someone else's battle. */
  static alwaysCombat(effects: ActiveRelicEffect[]): { attack: number, life: number } {
    return this.defenderCombat(effects, null)
  }

  static defenseLife(effects: ActiveRelicEffect[], city_id: string): number {
    return product(effectsOf(effects, 'defense_life_multiplier')
      .filter(entry => entry.city_id === city_id)
      .map(entry => entry.effect.value))
  }

  /** Speed multiplier of a movement leaving `origin_city_id` (`null`: an outpost or a field cell). */
  static movementSpeed(effects: ActiveRelicEffect[], {
    origin_city_id,
    has_combat,
  }: { origin_city_id: string | null, has_combat: boolean }): number {
    return product(effectsOf(effects, 'movement_speed_multiplier')
      .filter(entry => entry.effect.from === 'player' || (origin_city_id !== null && entry.city_id === origin_city_id))
      .filter(entry => entry.effect.applies === 'all' || (entry.effect.applies === 'combat') === has_combat)
      .map(entry => entry.effect.value))
  }

  static carrierCapacity(effects: ActiveRelicEffect[]): number {
    return product(effectsOf(effects, 'carrier_capacity_multiplier').map(entry => entry.effect.value))
  }

  /** Extra detection levels against attacks targeting `city_id`. */
  static detectionBonus(effects: ActiveRelicEffect[], city_id: string | null): number {
    if (city_id === null) {
      return 0
    }
    return effectsOf(effects, 'detection_bonus')
      .filter(entry => entry.city_id === city_id)
      .reduce((acc, entry) => acc + entry.effect.levels, 0)
  }

  static maxDetectionBonus(effects: ActiveRelicEffect[]): number {
    const by_city = new Map<string, number>()
    for (const entry of effectsOf(effects, 'detection_bonus')) {
      by_city.set(entry.city_id, (by_city.get(entry.city_id) ?? 0) + entry.effect.levels)
    }
    return Math.max(0, ...by_city.values())
  }

  /** Attacks leaving `origin_city_id` are hidden from incoming lists (« Nuit sans étoiles »). */
  static concealsAttacksFrom(effects: ActiveRelicEffect[], origin_city_id: string | null): boolean {
    return origin_city_id !== null && effectsOf(effects, 'conceal_outgoing_attacks').some(entry => entry.city_id === origin_city_id)
  }

  static lootShelter(effects: ActiveRelicEffect[], city_id: string): number {
    return product(effectsOf(effects, 'loot_shelter_multiplier')
      .filter(entry => entry.city_id === city_id)
      .map(entry => entry.effect.value))
  }

  /** Σ `theft_chance_delta` of the defender's awake copies held in `city_id`. */
  static theftDelta(effects: ActiveRelicEffect[], city_id: string): number {
    return effectsOf(effects, 'theft_chance_delta')
      .filter(entry => entry.city_id === city_id)
      .reduce((acc, entry) => acc + entry.effect.value, 0)
  }

  static expeditionReward(effects: ActiveRelicEffect[]): number {
    return product(effectsOf(effects, 'expedition_reward_multiplier').map(entry => entry.effect.value))
  }

  /** Extra target score the system faction's planner gives to the holder's cities. */
  static systemAggression(effects: ActiveRelicEffect[], faction: FactionCode): number {
    return effectsOf(effects, 'system_aggression')
      .filter(entry => entry.effect.faction === faction)
      .reduce((acc, entry) => acc + entry.effect.score, 0)
  }
}
