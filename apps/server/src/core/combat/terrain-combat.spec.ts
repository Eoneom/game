import assert from 'node:assert/strict'
import { CombatService } from '#core/combat/combat-service'
import { EXPOSURE_LIFE_MULT } from '#core/combat/constant/exposure'
import { NEUTRAL_COMBAT_MODIFIERS } from '#core/combat/type/battle-stack'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { DefenseCode } from '#core/defense/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import { TERRAIN_DEFENSE_MULTIPLIER } from '#core/world/constant/terrain'
import { Terrain } from '#core/world/value/terrain'

const round = (terrain: number | undefined, with_rampart = false) => CombatService.advanceRound({
  round: 1,
  attacker_stacks: [
    {
      code: TroopCode.LEGIONNAIRE,
      count: 10,
    },
  ],
  defender_stacks: [
    {
      code: TroopCode.LEGIONNAIRE,
      count: 10,
    },
    ...(with_rampart
      ? [
        {
          kind: 'defense' as const,
          code: DefenseCode.RAMPART,
          count: 10,
        },
      ]
      : []),
  ],
  attacker_strategy: CombatStrategy.BALANCED,
  defender_strategy: CombatStrategy.BALANCED,
  defender_modifiers: terrain === undefined
    ? NEUTRAL_COMBAT_MODIFIERS
    : {
      ...NEUTRAL_COMBAT_MODIFIERS,
      terrain,
    },
})

describe('terrain of the battle cell (slice 055 §7)', () => {
  it('has the multiplier table of the slice', () => {
    assert.equal(TERRAIN_DEFENSE_MULTIPLIER[Terrain.MOUNTAIN], 1.25)
    assert.equal(TERRAIN_DEFENSE_MULTIPLIER[Terrain.HILLS], 1.15)
    assert.equal(TERRAIN_DEFENSE_MULTIPLIER[Terrain.FOREST], 1.15)
    assert.equal(TERRAIN_DEFENSE_MULTIPLIER[Terrain.MEGACITY], 1.1)
    assert.equal(TERRAIN_DEFENSE_MULTIPLIER[Terrain.RUINS], 1.05)
    assert.equal(TERRAIN_DEFENSE_MULTIPLIER[Terrain.DEAD_FOREST], 1.05)
    for (const terrain of [
      Terrain.PLAIN,
      Terrain.SCRUB,
      Terrain.SCORCHED_PLAIN,
      Terrain.DESERT,
      Terrain.DUNES,
      Terrain.SALT_FLAT,
      Terrain.DATACENTER,
      Terrain.MARSH,
    ]) {
      assert.equal(TERRAIN_DEFENSE_MULTIPLIER[terrain], 0.95)
    }
    assert.equal(TERRAIN_DEFENSE_MULTIPLIER[Terrain.DROWNED_CITY], 0.9)
  })

  it('multiplies the defending troops life on every terrain of the table', () => {
    const neutral = round(undefined).round_summary.defender_life_pool
    assert.equal(neutral, Math.floor(10 * 15 * EXPOSURE_LIFE_MULT))
    for (const terrain of Object.values(Terrain)) {
      const multiplier = TERRAIN_DEFENSE_MULTIPLIER[terrain]
      assert.equal(round(multiplier).round_summary.defender_life_pool, Math.floor(neutral * multiplier), terrain)
    }
  })

  it('leaves city defenses and the attacker untouched', () => {
    const plain = round(undefined, true).round_summary
    const mountain = round(1.25, true).round_summary
    const troops = Math.floor(10 * 15 * EXPOSURE_LIFE_MULT)
    assert.equal(mountain.defender_life_pool - plain.defender_life_pool, Math.floor(troops * 1.25) - troops)
    assert.equal(mountain.attacker_life_pool, plain.attacker_life_pool)
    assert.equal(mountain.defender_attack_pool, plain.defender_attack_pool)
  })
})
