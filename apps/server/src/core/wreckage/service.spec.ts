import { DefenseCode } from '#core/defense/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import { WreckageService } from '#core/wreckage/service'

const state = ({
  attacker_losses = [],
  defender_losses = [],
  defender_stacks = [],
}: {
  attacker_losses?: Parameters<typeof WreckageService.fromBattle>[0]['state_json']['cumulative_attacker_losses']
  defender_losses?: Parameters<typeof WreckageService.fromBattle>[0]['state_json']['cumulative_defender_losses']
  defender_stacks?: Parameters<typeof WreckageService.fromBattle>[0]['state_json']['defender_stacks']
}) => ({
  cumulative_attacker_losses: attacker_losses,
  cumulative_defender_losses: defender_losses,
  defender_stacks,
})

describe('WreckageService (slice 048)', () => {
  describe('fromBattle', () => {
    it('leaves 30 % of plastic, 15 % of mushroom and 20 % of plasma, never water', () => {
      expect(WreckageService.fromBattle({
        state_json: state({
          attacker_losses: [
            {
              code: TroopCode.LEGIONNAIRE,
              count: 100
            } 
          ]
        }),
        attacker_wins: false,
      })).toEqual({
        plastic: 37_500,
        mushroom: 18_750,
        plasma: 0,
      })
      expect(WreckageService.fromBattle({
        state_json: state({
          defender_losses: [
            {
              kind: 'defense',
              code: DefenseCode.PLASMA_BATTERY,
              count: 10
            } 
          ]
        }),
        attacker_wins: false,
      })).toEqual({
        plastic: 4_500,
        mushroom: 1_500,
        plasma: 600,
      })
    })

    it('floors the total, not each line', () => {
      // 2 × 1 250 × 15 % = 375 mushroom; floored per line it would be 187 + 187.
      expect(WreckageService.fromBattle({
        state_json: state({
          attacker_losses: [
            {
              code: TroopCode.LEGIONNAIRE,
              count: 1
            } 
          ],
          defender_losses: [
            {
              code: TroopCode.LEGIONNAIRE,
              count: 1
            } 
          ],
        }),
        attacker_wins: false,
      }).mushroom).toBe(375)
    })

    it('leaves nothing for consumed minefields and holo decoys', () => {
      expect(WreckageService.fromBattle({
        state_json: state({
          defender_losses: [
            {
              kind: 'defense',
              code: DefenseCode.MINEFIELD,
              count: 50
            },
            {
              kind: 'defense',
              code: DefenseCode.HOLO_DECOY,
              count: 20
            },
          ]
        }),
        attacker_wins: true,
      })).toEqual({
        plastic: 0,
        mushroom: 0,
        plasma: 0,
      })
    })

    it('subtracts the mycelium walls that grew back', () => {
      // 10 walls destroyed, 3 regrown: 7 × 400 × 30 % plastic, 7 × 700 × 15 % mushroom.
      expect(WreckageService.fromBattle({
        state_json: state({
          defender_losses: [
            {
              kind: 'defense',
              code: DefenseCode.MYCELIUM_WALL,
              count: 10
            } 
          ]
        }),
        attacker_wins: false,
        regrown_defenses: [
          {
            code: DefenseCode.MYCELIUM_WALL,
            count: 3
          } 
        ],
      })).toEqual({
        plastic: 840,
        mushroom: 735,
        plasma: 0,
      })
    })

    it('adds the defender stacks still standing when the attacker wins (destroyed with the capture)', () => {
      const json = state({
        defender_stacks: [
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 2
          },
          {
            kind: 'defense',
            code: DefenseCode.RAMPART,
            count: 1
          },
        ]
      })
      expect(WreckageService.fromBattle({
        state_json: json,
        attacker_wins: true,
      })).toEqual({
        // (2 × 1 500 + 800) × 30 %, (2 × 1 000 + 400) × 15 %
        plastic: 1_140,
        mushroom: 360,
        plasma: 0,
      })
      expect(WreckageService.fromBattle({
        state_json: json,
        attacker_wins: false,
      })).toEqual({
        plastic: 0,
        mushroom: 0,
        plasma: 0,
      })
    })

    it('includes the reinforcement losses', () => {
      expect(WreckageService.fromBattle({
        state_json: state({
          defender_losses: [
            {
              code: TroopCode.LEGIONNAIRE,
              count: 4,
              player_id: 'ally'
            } 
          ]
        }),
        attacker_wins: false,
      }).plastic).toBe(1_500)
    })
  })

  describe('haul', () => {
    it('takes plasma, then plastic, then mushroom, up to the capacity in units', () => {
      expect(WreckageService.haul({
        storage: {
          plastic: 10_000,
          mushroom: 5_000,
          plasma: 600,
        },
        capacity: 8_000,
      })).toEqual({
        hauled: {
          plastic: 7_400,
          mushroom: 0,
          plasma: 600,
        },
        storage: {
          plastic: 2_600,
          mushroom: 5_000,
          plasma: 0,
        },
      })
    })

    it('takes nothing without capacity', () => {
      expect(WreckageService.haul({
        storage: {
          plastic: 10,
          mushroom: 10,
          plasma: 10,
        },
        capacity: 0,
      }).hauled).toEqual({
        plastic: 0,
        mushroom: 0,
        plasma: 0,
      })
    })
  })

  it('isEmpty only when every amount is 0', () => {
    expect(WreckageService.isEmpty({
      plastic: 0,
      mushroom: 0,
      plasma: 0
    })).toBe(true)
    expect(WreckageService.isEmpty({
      plastic: 0,
      mushroom: 1,
      plasma: 0
    })).toBe(false)
  })
})
