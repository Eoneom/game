import { ownSurvivors } from '#core/combat/report-survivors'
import { BattleStack } from '#core/combat/type/battle-stack'
import { ReportPerspective } from '#core/combat/value/report-perspective'
import { DefenseCode } from '#core/defense/constant/code'
import { TroopCode } from '#core/troop/constant/code'

describe('ownSurvivors (slice 075)', () => {
  const attacker_stacks: BattleStack[] = [
    {
      code: TroopCode.LEGIONNAIRE,
      count: 8,
    },
    {
      code: TroopCode.EXPLORER,
      count: 0,
    },
    {
      code: TroopCode.LEGIONNAIRE,
      count: 3,
      player_id: 'helper-id',
    },
  ]
  const defender_stacks: BattleStack[] = [
    {
      code: TroopCode.WAR_MACHINE,
      count: 4,
    },
    {
      kind: 'defense',
      code: DefenseCode.TURRET,
      count: 2,
    },
    {
      kind: 'militia',
      count: 5,
    },
    {
      code: TroopCode.LEGIONNAIRE,
      count: 6,
      player_id: 'ally-id',
    },
    {
      code: TroopCode.EXPLORER,
      count: 1,
      player_id: 'other-ally-id',
    },
  ]
  const shared = {
    state: {
      attacker_stacks,
      defender_stacks,
    },
    attacker_player_id: 'attacker-id',
    defender_player_id: 'defender-id',
  }

  it('gives the attacker its own stacks, without emptied ones nor a helper\'s', () => {
    expect(ownSurvivors({
      ...shared,
      perspective: ReportPerspective.ATTACKER,
      viewer_id: 'attacker-id',
    })).toEqual([
      {
        code: TroopCode.LEGIONNAIRE,
        count: 8,
      },
    ])
  })

  it('gives a liberation helper its own attacker stacks', () => {
    expect(ownSurvivors({
      ...shared,
      perspective: ReportPerspective.ATTACKER,
      viewer_id: 'helper-id',
    })).toEqual([
      {
        code: TroopCode.LEGIONNAIRE,
        count: 3,
        player_id: 'helper-id',
      },
    ])
  })

  it('gives the defender its troops, defenses and militia, never the reinforcements', () => {
    expect(ownSurvivors({
      ...shared,
      perspective: ReportPerspective.DEFENDER,
      viewer_id: 'defender-id',
    })).toEqual(defender_stacks.slice(0, 3))
  })

  it('gives a reinforcement only the stacks with its own player id', () => {
    expect(ownSurvivors({
      ...shared,
      perspective: ReportPerspective.REINFORCEMENT,
      viewer_id: 'ally-id',
    })).toEqual([
      {
        code: TroopCode.LEGIONNAIRE,
        count: 6,
        player_id: 'ally-id',
      },
    ])
  })

  it('is null when the battle state has no stacks of the reader\'s side', () => {
    expect(ownSurvivors({
      ...shared,
      state: {},
      perspective: ReportPerspective.DEFENDER,
      viewer_id: 'defender-id',
    })).toBeNull()
  })
})
