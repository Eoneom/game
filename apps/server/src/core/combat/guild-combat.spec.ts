import { CombatService } from '#core/combat/combat-service'
import type { BattleStack } from '#core/combat/type/battle-stack'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { DefenseCode } from '#core/defense/constant/code'
import { TroopCode } from '#core/troop/constant/code'

const round = (attacker_stacks: BattleStack[], defender_stacks: BattleStack[]) => CombatService.advanceRound({
  round: 1,
  attacker_stacks,
  defender_stacks,
  attacker_strategy: CombatStrategy.BALANCED,
  defender_strategy: CombatStrategy.BALANCED,
}).round_summary

describe('guild exclusives in battle (slice 056)', () => {
  it('« Brise-murs » hit defenses twice as hard, not troops', () => {
    const walls: BattleStack[] = [
      {
        kind: 'defense',
        code: DefenseCode.RAMPART,
        count: 50,
      },
    ]
    const troops: BattleStack[] = [
      {
        code: TroopCode.LEGIONNAIRE,
        count: 50,
      },
    ]
    const breachers: BattleStack[] = [
      {
        code: TroopCode.ARMY_BREACHER,
        count: 20,
      },
    ]
    const against_walls = round(breachers, walls).attacker_attack_pool
    const against_troops = round(breachers, troops).attacker_attack_pool
    expect(against_walls).toBeCloseTo(against_troops * 2)
  })

  it('a standing « Bastion mobile » shields the other defenses (life ÷ 0.9)', () => {
    const attacker: BattleStack[] = [
      {
        code: TroopCode.LEGIONNAIRE,
        count: 10,
      },
    ]
    const turrets: BattleStack = {
      kind: 'defense',
      code: DefenseCode.TURRET,
      count: 30,
    }
    const alone = round(attacker, [ turrets ]).defender_life_pool
    const shielded = round(attacker, [
      turrets,
      {
        kind: 'defense',
        code: DefenseCode.WARDENS_BULWARK,
        count: 1,
      },
    ]).defender_life_pool
    expect(shielded).toBeCloseTo(alone / 0.9 + 200)
  })
})
