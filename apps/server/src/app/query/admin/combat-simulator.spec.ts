import * as simulate from '#command/combat/simulate'
import {
  type CombatSimulatorInput,
  simulateAdminCombat,
} from '#app/query/admin/combat-simulator'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { DefenseCode } from '#core/defense/constant/code'
import { TechnologyService } from '#core/technology/service'
import { TroopCode } from '#core/troop/constant/code'
import { TERRAIN_DEFENSE_MULTIPLIER } from '#core/world/constant/terrain'
import { Terrain } from '#core/world/value/terrain'

const NO_LEVELS = {
  ballistic_alloys: 0,
  organic_plating: 0,
  fortification: 0,
}

const input = (overrides: Partial<CombatSimulatorInput> = {}): CombatSimulatorInput => ({
  attacker_stacks: [ {
    code: TroopCode.INTERCEPTOR,
    count: 5
  } ],
  defender_stacks: [ {
    code: TroopCode.DISRUPTOR,
    count: 5
  } ],
  defender_defense_stacks: [],
  attacker_strategy: CombatStrategy.BALANCED,
  defender_strategy: CombatStrategy.BALANCED,
  attacker_technology_levels: NO_LEVELS,
  defender_technology_levels: NO_LEVELS,
  attacker_militia: 0,
  defender_militia: 0,
  terrain: null,
  ...overrides,
})

/** The admin combat simulator (slices 027, 029, 055, 070), out of its handler since slice 073. */
describe('simulateAdminCombat', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const spySimulation = () => vi.spyOn(simulate, 'simulateCombat').mockReturnValue({
    winner: BattleWinner.DRAW,
    round_summaries: [],
    final_attacker_stacks: [],
    final_defender_stacks: [],
  })

  it('builds the Arsenal modifiers of each side, neutral at level 0', () => {
    const simulation = spySimulation()

    simulateAdminCombat(input({
      attacker_technology_levels: {
        ...NO_LEVELS,
        ballistic_alloys: 3,
        organic_plating: 2
      }
    }))

    const params = simulation.mock.calls[0][0]
    expect(params.attacker_modifiers).toEqual(TechnologyService.getCombatModifiers({
      ballistic_alloys_level: 3,
      organic_plating_level: 2,
    }))
    expect(params.defender_modifiers).toEqual({
      attack: 1,
      life: 1
    })
    expect(params).not.toHaveProperty('defender_plasma')
  })

  it('adds Fortification above level 0, the defender terrain, the defenses, the militia and the city plasma', () => {
    const simulation = spySimulation()

    simulateAdminCombat(input({
      defender_defense_stacks: [ {
        kind: 'defense',
        code: DefenseCode.RAMPART,
        count: 10
      } ],
      defender_technology_levels: {
        ...NO_LEVELS,
        fortification: 3
      },
      terrain: Terrain.FOREST,
      attacker_militia: 4,
      defender_militia: 12,
      defender_city_plasma: 50,
    }))

    const params = simulation.mock.calls[0][0]
    expect(params.defender_modifiers).toEqual({
      attack: 1,
      life: 1,
      fortification: TechnologyService.getFortificationMultiplier({ fortification_level: 3 }),
      terrain: TERRAIN_DEFENSE_MULTIPLIER[Terrain.FOREST],
    })
    expect(params.attacker_modifiers?.terrain).toBeUndefined()
    expect(params.attacker_stacks).toEqual([
      {
        code: TroopCode.INTERCEPTOR,
        count: 5
      },
      {
        kind: 'militia',
        count: 4
      },
    ])
    expect(params.defender_stacks).toEqual([
      {
        code: TroopCode.DISRUPTOR,
        count: 5
      },
      {
        kind: 'defense',
        code: DefenseCode.RAMPART,
        count: 10
      },
      {
        kind: 'militia',
        count: 12
      },
    ])
    expect(params.defender_plasma).toBe(50)
  })

  it('answers the battle round by round with wire stacks', () => {
    vi.spyOn(simulate, 'simulateCombat').mockReturnValue({
      winner: BattleWinner.DEFENDER,
      round_summaries: [ {
        round: 1,
        attacker_attack_pool: 70,
        defender_attack_pool: 80,
        attacker_life_pool: 150,
        defender_life_pool: 600,
        attacker_losses: [ {
          code: TroopCode.INTERCEPTOR,
          count: 1
        } ],
        defender_losses: [
          {
            kind: 'defense',
            code: DefenseCode.RAMPART,
            count: 1
          },
          {
            kind: 'militia',
            count: 2
          },
        ],
        shield_reduction: 0.04,
      } ],
      final_attacker_stacks: [ {
        code: TroopCode.INTERCEPTOR,
        count: 4
      } ],
      final_defender_stacks: [],
    })

    expect(simulateAdminCombat(input())).toEqual({
      winner: 'defender',
      round_summaries: [ {
        round: 1,
        attacker_attack_pool: 70,
        defender_attack_pool: 80,
        attacker_life_pool: 150,
        defender_life_pool: 600,
        attacker_losses: [ {
          troop_code: TroopCode.INTERCEPTOR,
          count: 1
        } ],
        defender_losses: [
          {
            defense_code: DefenseCode.RAMPART,
            count: 1
          },
          {
            militia: true,
            count: 2
          },
        ],
        shield_reduction: 0.04,
      } ],
      final_attacker_stacks: [ {
        troop_code: TroopCode.INTERCEPTOR,
        count: 4
      } ],
      final_defender_stacks: [],
    })
  })

  it('runs a real battle without modifiers', () => {
    const result = simulateAdminCombat(input())

    expect([
      'attacker',
      'defender',
      'draw',
      null,
    ]).toContain(result.winner)
    expect(result.round_summaries.length).toBeGreaterThan(0)
  })
})
