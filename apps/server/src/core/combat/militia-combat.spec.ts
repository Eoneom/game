import assert from 'node:assert/strict'
import { CombatService } from '#core/combat/combat-service'
import { NEUTRAL_COMBAT_MODIFIERS } from '#core/combat/type/battle-stack'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { cityFullMilitia } from '#core/city/militia'
import { FactionCode } from '#core/faction/constant/code'
import { rosterFor } from '#core/player/system/goal/roster'
import { TroopCode } from '#core/troop/constant/code'
import { lostValue } from '#core/ranking/military'

const militia = (count: number) => ({
  kind: 'militia' as const,
  count,
})

describe('militia in combat (slice 070 §1.2)', () => {
  // The 2026-12-03 case: 10 basic combat units against a 2 538-point city that had no defender left.
  for (const faction of [
    FactionCode.THE_CONFEDERATION,
    FactionCode.THE_SYMBIOSIS,
    FactionCode.THE_ASH_LITURGY,
    FactionCode.THE_SINGULARITY,
  ]) {
    it(`holds a 2 538-point city against 10 basic combat units of ${faction}, whatever the attacker's strategy`, () => {
      const basic = rosterFor(faction).combat[0]
      assert.ok(basic)
      for (const strategy of Object.values(CombatStrategy)) {
        const result = CombatService.simulateBattle({
          attacker_stacks: [
            {
              code: basic,
              count: 10,
            },
          ],
          defender_stacks: [ militia(cityFullMilitia(2538)) ],
          attacker_strategy: strategy,
          defender_strategy: CombatStrategy.BALANCED,
        })
        assert.equal(result.winner, BattleWinner.DEFENDER, `${basic} ${strategy}`)
      }
    })
  }

  it('keeps the defender in the fight: a place with only militia is not an empty win', () => {
    const result = CombatService.simulateBattle({
      attacker_stacks: [
        {
          code: TroopCode.LEGIONNAIRE,
          count: 1,
        },
      ],
      defender_stacks: [ militia(10) ],
      attacker_strategy: CombatStrategy.BALANCED,
      defender_strategy: CombatStrategy.BALANCED,
    })
    assert.notEqual(result.winner, BattleWinner.ATTACKER)
  })

  it('falls to a large enough army', () => {
    const result = CombatService.simulateBattle({
      attacker_stacks: [
        {
          code: TroopCode.LEGIONNAIRE,
          count: 600,
        },
      ],
      defender_stacks: [ militia(50) ],
      attacker_strategy: CombatStrategy.BALANCED,
      defender_strategy: CombatStrategy.BALANCED,
    })
    assert.equal(result.winner, BattleWinner.ATTACKER)
  })

  it('takes the terrain and the fortification, never the faction bonus', () => {
    const base = CombatService.advanceRound({
      round: 1,
      attacker_stacks: [
        {
          code: TroopCode.LEGIONNAIRE,
          count: 1,
        },
      ],
      defender_stacks: [ militia(20) ],
      attacker_strategy: CombatStrategy.BALANCED,
      defender_strategy: CombatStrategy.BALANCED,
    }).round_summary.defender_life_pool
    const mountain = CombatService.advanceRound({
      round: 1,
      attacker_stacks: [
        {
          code: TroopCode.LEGIONNAIRE,
          count: 1,
        },
      ],
      defender_stacks: [ militia(20) ],
      attacker_strategy: CombatStrategy.BALANCED,
      defender_strategy: CombatStrategy.BALANCED,
      defender_modifiers: {
        ...NEUTRAL_COMBAT_MODIFIERS,
        terrain: 1.25,
      },
    }).round_summary.defender_life_pool
    const faction = CombatService.advanceRound({
      round: 1,
      attacker_stacks: [
        {
          code: TroopCode.LEGIONNAIRE,
          count: 1,
        },
      ],
      defender_stacks: [ militia(20) ],
      attacker_strategy: CombatStrategy.BALANCED,
      defender_strategy: CombatStrategy.BALANCED,
      defender_modifiers: {
        ...NEUTRAL_COMBAT_MODIFIERS,
        attack: 1.5,
        life: 1.5,
      },
    }).round_summary.defender_life_pool
    assert.ok(mountain > base)
    assert.equal(faction, base)
  })

  it('has no military value', () => {
    assert.equal(lostValue([ militia(50) ]), 0)
  })
})
