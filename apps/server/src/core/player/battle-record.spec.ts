import {
  BattleRecordBattle,
  battleRecordDeltas,
  battleUnitsDestroyed,
  battleValue,
  isAttackerWin,
  mergeBattleRecordDeltas
} from '#core/player/battle-record'
import { BattleStack } from '#core/combat/type/battle-stack'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { DefenseCode } from '#core/defense/constant/code'
import { TroopCode } from '#core/troop/constant/code'

const LEGIONNAIRE_VALUE = 2500
const TURRET_VALUE = 1600

const NO_LOOT = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0
}

const legion = (count: number, player_id?: string): BattleStack => ({
  code: TroopCode.LEGIONNAIRE,
  count,
  ...(player_id ? { player_id } : {}),
})

const battleOf = ({
  winner,
  attacker_stacks = [ legion(5) ],
  defender_stacks = [],
  cumulative_attacker_losses = [],
  cumulative_defender_losses = [],
}: {
  winner: BattleWinner
  attacker_stacks?: BattleStack[]
  defender_stacks?: BattleStack[]
  cumulative_attacker_losses?: BattleStack[]
  cumulative_defender_losses?: BattleStack[]
}): BattleRecordBattle => ({
  id: 'battle-1',
  attacker_player_id: 'attacker',
  defender_player_id: 'host',
  winner,
  state_json: {
    attacker_stacks,
    defender_stacks,
    attacker_origin: {
      x: 0,
      y: 0
    },
    cumulative_attacker_losses,
    cumulative_defender_losses,
  },
})

const deltasOf = (battle: BattleRecordBattle, overrides: { captured?: boolean, loot?: typeof NO_LOOT } = {}) => {
  const attacker_wins = isAttackerWin({
    winner: battle.winner,
    attacker_stacks: battle.state_json.attacker_stacks
  })
  return battleRecordDeltas({
    battle,
    attacker_wins,
    captured: overrides.captured ?? false,
    destroyed_defender_stacks: attacker_wins ? battle.state_json.defender_stacks : [],
    loot: overrides.loot ?? NO_LOOT,
  })
}

const byPlayer = (deltas: ReturnType<typeof deltasOf>) => new Map(deltas.map(delta => [
  delta.player_id,
  delta
]))

describe('battle record deltas (slice 054)', () => {
  describe('outcome classes', () => {
    it('counts an attack won for the attacker and a defense lost for the host and every reinforcement owner', () => {
      const deltas = byPlayer(deltasOf(battleOf({
        winner: BattleWinner.ATTACKER,
        cumulative_defender_losses: [
          legion(2),
          legion(1, 'ally')
        ],
      })))

      expect(deltas.get('attacker')).toMatchObject({
        attacks_won: 1,
        attacks_lost: 0,
        attacks_drawn: 0,
        defenses_held: 0,
        defenses_lost: 0
      })
      expect(deltas.get('host')).toMatchObject({
        defenses_lost: 1,
        defenses_held: 0,
        attacks_won: 0
      })
      expect(deltas.get('ally')).toMatchObject({
        defenses_lost: 1,
        defenses_held: 0
      })
    })

    it('counts an attack lost and defenses held when the defender wins', () => {
      const deltas = byPlayer(deltasOf(battleOf({
        winner: BattleWinner.DEFENDER,
        defender_stacks: [
          legion(3),
          legion(1, 'ally')
        ],
      })))

      expect(deltas.get('attacker')).toMatchObject({
        attacks_lost: 1,
        attacks_won: 0,
        attacks_drawn: 0
      })
      expect(deltas.get('host')).toMatchObject({
        defenses_held: 1,
        defenses_lost: 0
      })
      expect(deltas.get('ally')).toMatchObject({
        defenses_held: 1,
        defenses_lost: 0
      })
    })

    it('counts a draw for the attacker and a defense held for the defenders', () => {
      const deltas = byPlayer(deltasOf(battleOf({ winner: BattleWinner.DRAW })))

      expect(deltas.get('attacker')).toMatchObject({
        attacks_drawn: 1,
        attacks_won: 0,
        attacks_lost: 0
      })
      expect(deltas.get('host')).toMatchObject({
        defenses_held: 1,
        defenses_lost: 0
      })
    })

    it('treats winner = attacker without surviving combat troops as a draw', () => {
      const battle = battleOf({
        winner: BattleWinner.ATTACKER,
        attacker_stacks: [
          legion(0),
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 4
          }
        ],
      })

      expect(isAttackerWin({
        winner: battle.winner,
        attacker_stacks: battle.state_json.attacker_stacks
      })).toBe(false)
      const deltas = byPlayer(deltasOf(battle))
      expect(deltas.get('attacker')).toMatchObject({
        attacks_drawn: 1,
        attacks_won: 0
      })
      expect(deltas.get('host')).toMatchObject({ defenses_held: 1 })
    })

    it('gives system players deltas like anyone (every battle counts)', () => {
      const battle = {
        ...battleOf({ winner: BattleWinner.DEFENDER }),
        defender_player_id: 'system-host'
      }
      expect(deltasOf(battle).map(delta => delta.player_id)).toEqual([
        'attacker',
        'system-host'
      ])
    })
  })

  describe('units destroyed and lost', () => {
    it('credits the attacker with defender losses plus the standing stacks destroyed with a capture', () => {
      const deltas = byPlayer(deltasOf(battleOf({
        winner: BattleWinner.ATTACKER,
        defender_stacks: [
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 4
          },
          {
            kind: 'defense',
            code: DefenseCode.TURRET,
            count: 1
          },
        ],
        cumulative_attacker_losses: [ legion(3) ],
        cumulative_defender_losses: [
          legion(2),
          {
            kind: 'defense',
            code: DefenseCode.TURRET,
            count: 2
          }
        ],
      })))

      expect(deltas.get('attacker')).toMatchObject({
        units_destroyed: 2 + 2 + 4 + 1,
        units_lost: 3
      })
      // The host lost its losses and its standing stacks.
      expect(deltas.get('host')).toMatchObject({
        units_destroyed: 3,
        units_lost: 2 + 2 + 4 + 1
      })
    })

    it('destroys no standing stacks when nothing is captured (horde battle, empty destroyed stacks)', () => {
      const battle = battleOf({
        winner: BattleWinner.ATTACKER,
        defender_stacks: [ legion(4) ],
        cumulative_defender_losses: [ legion(1) ],
      })
      const [ attacker ] = battleRecordDeltas({
        battle,
        attacker_wins: true,
        captured: false,
        destroyed_defender_stacks: [],
        loot: NO_LOOT,
      })
      expect(attacker.units_destroyed).toBe(1)
      expect(attacker.cities_captured).toBe(0)
    })

    it('splits the attacker losses between host and reinforcements by raw attack, the shares adding up', () => {
      const deltas = byPlayer(deltasOf(battleOf({
        winner: BattleWinner.DEFENDER,
        // Host 1 legionnaire, ally 2 legionnaires: attack 1 : 2.
        defender_stacks: [
          legion(1),
          legion(2, 'ally')
        ],
        cumulative_attacker_losses: [ legion(10) ],
      })))

      expect(deltas.get('ally')?.units_destroyed).toBe(6)
      expect(deltas.get('host')?.units_destroyed).toBe(4)
      expect((deltas.get('ally')?.units_destroyed ?? 0) + (deltas.get('host')?.units_destroyed ?? 0)).toBe(10)
    })

    it('counts each defender owner\'s own lines: host troops without owner and defenses, reinforcement troops by owner', () => {
      const deltas = byPlayer(deltasOf(battleOf({
        winner: BattleWinner.ATTACKER,
        defender_stacks: [ legion(2, 'ally') ],
        cumulative_defender_losses: [
          legion(3),
          legion(1, 'ally'),
          {
            kind: 'defense',
            code: DefenseCode.TURRET,
            count: 5
          },
        ],
      })))

      expect(deltas.get('host')?.units_lost).toBe(3 + 5)
      // Its loss line plus its standing stack destroyed with the capture.
      expect(deltas.get('ally')?.units_lost).toBe(1 + 2)
    })

    it('handles stacks stored before slices 029 / 033 (no kind, no player_id)', () => {
      const deltas = byPlayer(deltasOf(battleOf({
        winner: BattleWinner.DEFENDER,
        defender_stacks: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 2
          } 
        ],
        cumulative_attacker_losses: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 4
          } 
        ],
        cumulative_defender_losses: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 1
          } 
        ],
      })))

      expect([ ...deltas.keys() ]).toEqual([
        'attacker',
        'host'
      ])
      expect(deltas.get('host')).toMatchObject({
        units_destroyed: 4,
        units_lost: 1
      })
    })
  })

  describe('captures and loot (stored for slice 052)', () => {
    it('counts a city capture and the delivered loot for the attacker only', () => {
      const deltas = byPlayer(deltasOf(battleOf({ winner: BattleWinner.ATTACKER }), {
        captured: true,
        loot: {
          plastic: 100,
          mushroom: 50,
          plasma: 5,
          water: 2
        },
      }))

      expect(deltas.get('attacker')).toMatchObject({
        cities_captured: 1,
        loot_taken: 157
      })
      expect(deltas.get('host')).toMatchObject({
        cities_captured: 0,
        loot_taken: 0
      })
    })
  })

  describe('biggest battle', () => {
    it('values the battle with both sides\' resource value destroyed, the same for every participant', () => {
      const battle = battleOf({
        winner: BattleWinner.ATTACKER,
        defender_stacks: [
          {
            kind: 'defense',
            code: DefenseCode.TURRET,
            count: 1
          } 
        ],
        cumulative_attacker_losses: [ legion(2) ],
        cumulative_defender_losses: [ legion(1, 'ally') ],
      })
      const expected = 2 * LEGIONNAIRE_VALUE + LEGIONNAIRE_VALUE + TURRET_VALUE

      expect(battleValue({
        state_json: battle.state_json,
        destroyed_defender_stacks: battle.state_json.defender_stacks
      })).toBe(expected)
      expect(battleUnitsDestroyed({
        state_json: battle.state_json,
        destroyed_defender_stacks: battle.state_json.defender_stacks
      })).toBe(4)
      for (const delta of deltasOf(battle)) {
        expect(delta.biggest_battle_id).toBe('battle-1')
        expect(delta.biggest_battle_value).toBe(expected)
      }
    })

    it('ignores battles worth nothing', () => {
      for (const delta of deltasOf(battleOf({ winner: BattleWinner.DRAW }))) {
        expect(delta.biggest_battle_id).toBeNull()
        expect(delta.biggest_battle_value).toBe(0)
      }
    })

    it('replaces the biggest battle only when strictly larger when folding deltas, ties keep the earlier one', () => {
      const base = deltasOf(battleOf({
        winner: BattleWinner.DEFENDER,
        cumulative_attacker_losses: [ legion(2) ]
      }))[0]
      const merged = mergeBattleRecordDeltas([
        {
          ...base,
          biggest_battle_id: 'first',
          biggest_battle_value: 5000
        },
        {
          ...base,
          biggest_battle_id: 'tie',
          biggest_battle_value: 5000
        },
        {
          ...base,
          biggest_battle_id: null,
          biggest_battle_value: 0
        },
      ])
      expect(merged).toHaveLength(1)
      expect(merged[0]).toMatchObject({
        player_id: 'attacker',
        attacks_lost: 3,
        units_lost: 6,
        biggest_battle_id: 'first',
        biggest_battle_value: 5000,
      })

      const bigger = mergeBattleRecordDeltas([
        {
          ...base,
          biggest_battle_id: 'first',
          biggest_battle_value: 5000
        },
        {
          ...base,
          biggest_battle_id: 'second',
          biggest_battle_value: 5001
        },
      ])
      expect(bigger[0].biggest_battle_id).toBe('second')
    })
  })
})
