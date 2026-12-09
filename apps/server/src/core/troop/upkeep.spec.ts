import { troop_costs } from '#core/pricing/constant/troop'
import { RankingService } from '#core/ranking/service'
import { TroopCode } from '#core/troop/constant/code'
import {
  DESERTION_RATE_PER_HOUR,
  fieldRationsDivisor,
  rationingDivisor,
  refectoryDivisor,
  TROOP_UPKEEP,
  TROOP_UPKEEP_RATE,
  upkeepReduction,
} from '#core/troop/constant/upkeep'
import {
  desertionLosses,
  distributeDebit,
  initialUpkeepState,
  largestRemainder,
  mergeLosses,
  playerUpkeep,
  stackUpkeep,
  upkeepPosition,
  upkeepShareOfProduction,
  upkeepShares,
  upkeepStatus,
} from '#core/troop/upkeep'

const NO_LEVELS = {
  rationing_level: 0,
  field_rations_level: 0,
}

describe('troop upkeep (slice 077)', () => {
  describe('TROOP_UPKEEP', () => {
    it('is round(1 % × resource value, 2) for every code of today\'s costs', () => {
      for (const code of Object.values(TroopCode)) {
        const cost = troop_costs[code]
        const value = RankingService.resourceValue({
          plastic: cost.plastic ?? 0,
          mushroom: cost.mushroom ?? 0,
          plasma: cost.plasma ?? 0,
          water: 0,
        })
        expect(TROOP_UPKEEP[code]).toBe(Math.round(TROOP_UPKEEP_RATE * value * 100) / 100)
      }
      expect(TROOP_UPKEEP[TroopCode.LEGIONNAIRE]).toBe(25)
    })
  })

  describe('divisors', () => {
    it.each([
      [ 0, 1, 1, 1 ],
      [ 1, 1.08, 1.05, 1.05 ],
      [ 10, 1.8, 1.5, 1.5 ],
      [ 20, 2.6, 2, 2 ],
    ])('at level %i', (level, refectory, rationing, field) => {
      expect(refectoryDivisor(level)).toBeCloseTo(refectory)
      expect(rationingDivisor(level)).toBeCloseTo(rationing)
      expect(fieldRationsDivisor(level)).toBeCloseTo(field)
    })

    it('gives the reductions of §4', () => {
      expect(upkeepReduction(refectoryDivisor(10))).toBeCloseTo(0.444, 3)
      expect(upkeepReduction(rationingDivisor(20))).toBeCloseTo(0.5)
      expect(refectoryDivisor(-3)).toBe(1)
    })
  })

  describe('upkeepPosition', () => {
    const city = {
      owner_player_id: 'p1',
      refectory_level: 5,
      occupier_player_id: null,
    }

    it('an own city is En ville with its Réfectoire', () => {
      expect(upkeepPosition({
        in_movement: false,
        city,
      })).toEqual({
        position: 'en_ville',
        refectory_level: 5,
      })
    })

    it('a Reinforcement on an ally\'s city uses the host\'s Réfectoire', () => {
      expect(upkeepPosition({
        in_movement: false,
        city: {
          ...city,
          owner_player_id: 'host',
        },
      })).toEqual({
        position: 'en_ville',
        refectory_level: 5,
      })
    })

    it('an Occupation garrison, an outpost or field cell and a movement are En campagne', () => {
      const campagne = {
        position: 'en_campagne',
        refectory_level: 0,
      }
      expect(upkeepPosition({
        in_movement: false,
        city: {
          ...city,
          occupier_player_id: 'p2',
        },
      })).toEqual(campagne)
      expect(upkeepPosition({
        in_movement: false,
        city: null,
      })).toEqual(campagne)
      expect(upkeepPosition({
        in_movement: true,
        city,
      })).toEqual(campagne)
    })
  })

  describe('stackUpkeep and playerUpkeep', () => {
    it('applies Rationnement, then the Réfectoire En ville or Vivres de campagne En campagne', () => {
      const levels = {
        rationing_level: 10,
        field_rations_level: 10,
      }
      // §4.2 stacking: 25 / 1.5 / 2.2 = 7.6, and 25 / 1.5 / 1.5 = 11.1.
      expect(stackUpkeep({
        code: TroopCode.LEGIONNAIRE,
        count: 1,
        position: 'en_ville',
        refectory_level: 15,
        levels,
      })).toBeCloseTo(7.576, 3)
      expect(stackUpkeep({
        code: TroopCode.LEGIONNAIRE,
        count: 1,
        position: 'en_campagne',
        refectory_level: 15,
        levels,
      })).toBeCloseTo(11.111, 3)
      expect(stackUpkeep({
        code: TroopCode.LEGIONNAIRE,
        count: 0,
        position: 'en_ville',
        refectory_level: 0,
        levels,
      })).toBe(0)
    })

    it('sums the worked example A (§5.2)', () => {
      const stacks = [
        {
          code: TroopCode.LEGIONNAIRE,
          count: 600,
          position: 'en_ville' as const,
          refectory_level: 5,
        },
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 50,
          position: 'en_ville' as const,
          refectory_level: 5,
        },
        {
          code: TroopCode.EXPLORER,
          count: 20,
          position: 'en_ville' as const,
          refectory_level: 5,
        },
        {
          code: TroopCode.FARMER,
          count: 10,
          position: 'en_campagne' as const,
          refectory_level: 0,
        },
        {
          code: TroopCode.FARMER,
          count: 0,
          position: 'en_campagne' as const,
          refectory_level: 0,
        },
      ]
      expect(playerUpkeep(stacks, NO_LEVELS).raw).toBeCloseTo(16_402.6)
      const reduced = playerUpkeep(stacks, {
        rationing_level: 3,
        field_rations_level: 0,
      })
      expect(reduced.total).toBeCloseTo(10_225, 0)
      expect(reduced.en_ville + reduced.en_campagne).toBeCloseTo(reduced.total)
      expect(reduced.en_campagne).toBeCloseTo(150 / 1.15)
    })
  })

  describe('upkeepShares', () => {
    it('Fed: every city pays in proportion to its production', () => {
      const result = upkeepShares([
        {
          city_id: 'a',
          production: 300,
          stock: 0,
        },
        {
          city_id: 'b',
          production: 100,
          stock: 0,
        },
      ], 200)
      expect(result.fed).toBe(true)
      expect(result.shares.get('a')).toBe(150)
      expect(result.shares.get('b')).toBe(50)
      expect(result.reserves_hours).toBeNull()
    })

    it('Deficit: production plus the deficit drawn from the stocks', () => {
      const result = upkeepShares([
        {
          city_id: 'a',
          production: 50_000,
          stock: 300_000,
        },
        {
          city_id: 'b',
          production: 0,
          stock: 0,
        },
      ], 75_000)
      expect(result.fed).toBe(false)
      expect(result.deficit).toBe(25_000)
      expect(result.reserves_hours).toBe(12)
      expect(result.shares.get('a')).toBe(75_000)
      expect(result.shares.get('b')).toBe(0)
    })

    it('ΣP = 0: no upkeep is Fed, any upkeep is a deficit split evenly without stocks', () => {
      expect(upkeepShares([
        {
          city_id: 'a',
          production: 0,
          stock: 0,
        },
      ], 0).shares.get('a')).toBe(0)
      const result = upkeepShares([
        {
          city_id: 'a',
          production: 0,
          stock: 0,
        },
        {
          city_id: 'b',
          production: 0,
          stock: 0,
        },
      ], 10)
      expect(result.shares.get('a')).toBe(5)
      expect(result.reserves_hours).toBe(0)
    })
  })

  describe('largestRemainder', () => {
    it('splits whole units, ties to the first index, within caps', () => {
      expect(largestRemainder({
        total: 10,
        weights: [ 1, 1, 1 ],
      })).toEqual([ 4, 3, 3 ])
      expect(largestRemainder({
        total: 5,
        weights: [ 3, 1 ],
        caps: [ 2, 10 ],
      })).toEqual([ 2, 2 ])
      expect(largestRemainder({
        total: 3,
        weights: [ 0, 0 ],
      })).toEqual([ 0, 0 ])
    })
  })

  describe('distributeDebit', () => {
    it('pays by production when the stocks hold it', () => {
      const result = distributeDebit(100, [
        {
          city_id: 'b',
          production: 1,
          stock: 1_000,
        },
        {
          city_id: 'a',
          production: 3,
          stock: 1_000,
        },
      ])
      expect(result.paid.get('a')).toBe(75)
      expect(result.paid.get('b')).toBe(25)
      expect(result.unpaid).toBe(0)
    })

    it('draws the overflow from the other stocks in proportion to what is left', () => {
      const result = distributeDebit(100, [
        {
          city_id: 'a',
          production: 3,
          stock: 10,
        },
        {
          city_id: 'b',
          production: 1,
          stock: 1_000,
        },
      ])
      expect(result.paid.get('a')).toBe(10)
      expect(result.paid.get('b')).toBe(90)
      expect(result.unpaid).toBe(0)
    })

    it('takes everything by stock without production, and leaves unpaid only when every stock is empty', () => {
      const result = distributeDebit(100, [
        {
          city_id: 'a',
          production: 0,
          stock: 30,
        },
        {
          city_id: 'b',
          production: 0,
          stock: 10,
        },
      ])
      expect(result.paid.get('a')).toBe(30)
      expect(result.paid.get('b')).toBe(10)
      expect(result.unpaid).toBe(60)
      expect(distributeDebit(0, [
        {
          city_id: 'a',
          production: 1,
          stock: 0,
        },
      ]).unpaid).toBe(0)
    })
  })

  describe('desertionLosses', () => {
    it('loses 4 % × (1 − coverage) of the stationed units, with the fraction carried', () => {
      // Worked example C: 3,000 units at coverage 2/3 → 40 deserters.
      const result = desertionLosses({
        stacks: [
          {
            id: 's1',
            code: TroopCode.LEGIONNAIRE,
            count: 3_000,
            protected_count: 0,
          },
        ],
        coverage: 50 / 75,
        carry: 0,
      })
      expect(result.deserters).toBe(40)
      expect(result.taken).toEqual([ 40 ])
      expect(result.carry).toBeCloseTo(0, 6)
      const small = desertionLosses({
        stacks: [
          {
            id: 's1',
            code: TroopCode.LEGIONNAIRE,
            count: 10,
            protected_count: 0,
          },
        ],
        coverage: 0,
        carry: 0.5,
      })
      expect(small.deserters).toBe(0)
      expect(small.carry).toBeCloseTo(0.9)
    })

    it('spreads by count with ties to the higher upkeep, then the code', () => {
      const result = desertionLosses({
        stacks: [
          {
            id: 'a',
            code: TroopCode.LEGIONNAIRE,
            count: 50,
            protected_count: 0,
          },
          {
            id: 'b',
            code: TroopCode.GRENADIER,
            count: 50,
            protected_count: 0,
          },
        ],
        coverage: 0.75,
        carry: 0,
      })
      // 1 % of 100 = 1 unit: the tie goes to the Grenadier (31.2/h).
      expect(result.taken).toEqual([ 0, 1 ])
    })

    it('never picks protected units and keeps what it cannot take in the carry', () => {
      const result = desertionLosses({
        stacks: [
          {
            id: 'a',
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 100,
            protected_count: 100,
          },
          {
            id: 'b',
            code: TroopCode.LEGIONNAIRE,
            count: 2,
            protected_count: 0,
          },
        ],
        coverage: 0,
        carry: 0,
      })
      expect(result.taken).toEqual([ 0, 2 ])
      expect(result.deserters).toBe(2)
      expect(result.carry).toBeCloseTo(2.08)
    })

    it('never takes more than 4 % of the stationed units in one hour', () => {
      const result = desertionLosses({
        stacks: [
          {
            id: 'a',
            code: TroopCode.LEGIONNAIRE,
            count: 1_000,
            protected_count: 0,
          },
        ],
        coverage: 0,
        carry: 500,
      })
      expect(result.deserters).toBe(DESERTION_RATE_PER_HOUR * 1_000)
      expect(result.carry).toBeLessThanOrEqual(40)
    })
  })

  describe('status', () => {
    const HOUR = 3_600_000
    const state = initialUpkeepState({
      player_id: 'p1',
      at: 0,
      free_period_ms: 72 * HOUR,
    })

    it('free, fed, deficit, shortage then desertion', () => {
      expect(upkeepStatus({
        state,
        at: HOUR,
        game_hour_ms: HOUR,
      })).toBe('free')
      const charged = {
        ...state,
        charge_from: 0,
        rate_per_hour: 10,
        mushroom_production_per_hour: 20,
      }
      expect(upkeepStatus({
        state: charged,
        at: HOUR,
        game_hour_ms: HOUR,
      })).toBe('fed')
      expect(upkeepStatus({
        state: {
          ...charged,
          rate_per_hour: 30,
        },
        at: HOUR,
        game_hour_ms: HOUR,
      })).toBe('deficit')
      expect(upkeepStatus({
        state: {
          ...charged,
          shortage_since: 0,
        },
        at: 5 * HOUR,
        game_hour_ms: HOUR,
      })).toBe('shortage')
      expect(upkeepStatus({
        state: {
          ...charged,
          shortage_since: 0,
        },
        at: 6 * HOUR,
        game_hour_ms: HOUR,
      })).toBe('desertion')
    })

    it('share of production', () => {
      expect(upkeepShareOfProduction({
        rate_per_hour: 0,
        mushroom_production_per_hour: 0,
      })).toBe(0)
      expect(upkeepShareOfProduction({
        rate_per_hour: 5,
        mushroom_production_per_hour: 0,
      })).toBeNull()
      expect(upkeepShareOfProduction({
        rate_per_hour: 5,
        mushroom_production_per_hour: 20,
      })).toBe(0.25)
    })
  })

  it('merges losses by code and place', () => {
    const at = {
      x: 1,
      y: 2,
    }
    expect(mergeLosses([
      {
        code: TroopCode.LEGIONNAIRE,
        count: 2,
        coordinates: at,
      },
    ], [
      {
        code: TroopCode.LEGIONNAIRE,
        count: 3,
        coordinates: at,
      },
      {
        code: TroopCode.GRENADIER,
        count: 1,
        coordinates: at,
      },
    ])).toEqual([
      {
        code: TroopCode.LEGIONNAIRE,
        count: 5,
        coordinates: at,
      },
      {
        code: TroopCode.GRENADIER,
        count: 1,
        coordinates: at,
      },
    ])
  })
})
