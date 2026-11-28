import type { RelicEffect } from '#content/relics/schema'
import { FactionCode } from '#core/faction/constant/code'
import { RelicModifiers } from '#core/relic/modifiers'
import type { ActiveRelicEffect } from '#core/relic/type'

const entry = (effect: RelicEffect, city_id = 'city-a', overrides: Partial<ActiveRelicEffect> = {}): ActiveRelicEffect => ({
  relic_code: 'ostrel_prism',
  power_id: 'prism.focus',
  power_kind: 'passive',
  copy_id: 'copy',
  city_id,
  revealed: true,
  source: 'passive',
  effect,
  ...overrides,
})

describe('RelicModifiers (slice 050)', () => {
  it('multiplies production per resource: city scope on its city, player scope everywhere', () => {
    const effects = [
      entry({
        kind: 'production_multiplier',
        resource: 'plasma',
        value: 1.25,
        scope: 'city',
      }),
      entry({
        kind: 'production_multiplier',
        resource: 'plasma',
        value: 0.9,
        scope: 'player',
      }, 'city-b'),
      entry({
        kind: 'production_multiplier',
        resource: 'water',
        value: 0.8,
        scope: 'city',
      }, 'city-b'),
    ]
    expect(RelicModifiers.production(effects, 'city-a')).toEqual({
      plastic: 1,
      mushroom: 1,
      plasma: 1.125,
      water: 1,
    })
    expect(RelicModifiers.production(effects, 'city-b').water).toBe(0.8)
    expect(RelicModifiers.productionLines(effects, 'city-a').map(line => line.multiplier)).toEqual([
      1.25,
      0.9,
    ])
  })

  it('applies combat multipliers to the attack origin, the defended city or always', () => {
    const effects = [
      entry({
        kind: 'combat_attack_multiplier',
        value: 1.1,
        when: 'attacking_from_city',
      }),
      entry({
        kind: 'combat_life_multiplier',
        value: 1.2,
        when: 'defending_city',
      }),
      entry({
        kind: 'combat_attack_multiplier',
        value: 1.05,
        when: 'always',
      }, 'city-b'),
    ]
    expect(RelicModifiers.attackerCombat(effects, 'city-a')).toEqual({
      attack: 1.1 * 1.05,
      life: 1,
    })
    expect(RelicModifiers.attackerCombat(effects, null)).toEqual({
      attack: 1.05,
      life: 1,
    })
    expect(RelicModifiers.defenderCombat(effects, 'city-a')).toEqual({
      attack: 1.05,
      life: 1.2,
    })
    expect(RelicModifiers.alwaysCombat(effects)).toEqual({
      attack: 1.05,
      life: 1,
    })
  })

  it('splits movement speed between combat and non-combat movements, from the city or the player', () => {
    const effects = [
      entry({
        kind: 'movement_speed_multiplier',
        value: 1.1,
        applies: 'non_combat',
        from: 'player',
      }),
      entry({
        kind: 'movement_speed_multiplier',
        value: 0.9,
        applies: 'combat',
        from: 'city',
      }),
      entry({
        kind: 'movement_speed_multiplier',
        value: 1.3,
        applies: 'all',
        from: 'city',
      }, 'city-b'),
    ]
    expect(RelicModifiers.movementSpeed(effects, {
      origin_city_id: 'city-a',
      has_combat: true,
    })).toBe(0.9)
    expect(RelicModifiers.movementSpeed(effects, {
      origin_city_id: null,
      has_combat: false,
    })).toBe(1.1)
    expect(RelicModifiers.movementSpeed(effects, {
      origin_city_id: 'city-b',
      has_combat: false,
    })).toBeCloseTo(1.43)
  })

  it('folds detection, concealment, shelter, theft, carriers, expeditions, energy, defenses and AI aggression', () => {
    const effects = [
      entry({
        kind: 'detection_bonus',
        levels: 1,
      }),
      entry({ kind: 'conceal_outgoing_attacks' }, 'city-a', { source: 'active' }),
      entry({
        kind: 'loot_shelter_multiplier',
        value: 1.5,
      }),
      entry({
        kind: 'theft_chance_delta',
        value: -0.15,
      }),
      entry({
        kind: 'carrier_capacity_multiplier',
        value: 1.1,
      }, 'city-b'),
      entry({
        kind: 'expedition_reward_multiplier',
        value: 1.25,
      }, 'city-b'),
      entry({
        kind: 'energy_consumption_multiplier',
        value: 1.1,
      }),
      entry({
        kind: 'defense_life_multiplier',
        value: 1.15,
      }),
      entry({
        kind: 'system_aggression',
        faction: FactionCode.THE_ASH_LITURGY,
        score: 600,
      }),
    ]
    expect(RelicModifiers.detectionBonus(effects, 'city-a')).toBe(1)
    expect(RelicModifiers.detectionBonus(effects, 'city-b')).toBe(0)
    expect(RelicModifiers.maxDetectionBonus(effects)).toBe(1)
    expect(RelicModifiers.concealsAttacksFrom(effects, 'city-a')).toBe(true)
    expect(RelicModifiers.concealsAttacksFrom(effects, 'city-b')).toBe(false)
    expect(RelicModifiers.lootShelter(effects, 'city-a')).toBe(1.5)
    expect(RelicModifiers.theftDelta(effects, 'city-a')).toBe(-0.15)
    expect(RelicModifiers.carrierCapacity(effects)).toBe(1.1)
    expect(RelicModifiers.expeditionReward(effects)).toBe(1.25)
    expect(RelicModifiers.energyConsumption(effects, 'city-a')).toBe(1.1)
    expect(RelicModifiers.defenseLife(effects, 'city-a')).toBe(1.15)
    expect(RelicModifiers.systemAggression(effects, FactionCode.THE_ASH_LITURGY)).toBe(600)
    expect(RelicModifiers.systemAggression(effects, FactionCode.THE_TECHNOLOGICAL_SINGULARITY)).toBe(0)
  })

  it('is neutral without effects', () => {
    expect(RelicModifiers.production([], 'city-a')).toEqual({
      plastic: 1,
      mushroom: 1,
      plasma: 1,
      water: 1,
    })
    expect(RelicModifiers.movementSpeed([], {
      origin_city_id: 'city-a',
      has_combat: true,
    })).toBe(1)
  })
})
