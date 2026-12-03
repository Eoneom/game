import assert from 'node:assert/strict'
import {
  RESISTANCE_START,
  REVOLT_COOLDOWN_MS,
} from '#core/occupation/constant'
import {
  advanceResistance,
  combatUnits,
  coverage,
  distributeSabotage,
  garrisonPower,
  insurgentMilitia,
  insurgentPower,
  isTributeFull,
  requiredPower,
  resistanceGrowthPerHour,
  sabotageLosses,
  sabotageRatePerHour,
  splitTribute,
  takeTribute,
  tributeCap,
} from '#core/occupation/service'
import { TroopCode } from '#core/troop/constant/code'

const HOUR = 60 * 60 * 1000

describe('occupation rules (slice 070)', () => {
  describe('garrison', () => {
    it('counts the combat units only, at attack + life each', () => {
      const stacks = [
        {
          code: TroopCode.LEGIONNAIRE,
          count: 10,
        },
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 5,
        },
      ]
      assert.equal(garrisonPower(stacks), 10 * (11 + 15))
      assert.equal(combatUnits(stacks), 10)
    })

    it('requires the full militia\'s power and covers by the ratio', () => {
      assert.equal(requiredPower(50), 50 * 24)
      assert.equal(coverage({
        garrison_power: 600,
        required_power: 1200,
      }), 0.5)
      assert.equal(coverage({
        garrison_power: 600,
        required_power: 0,
      }), 1)
    })
  })

  describe('resistance', () => {
    it('starts at 10 and grows with the policy and the shortfall, calms with the excess up to twice the requirement', () => {
      assert.equal(RESISTANCE_START, 10)
      assert.equal(resistanceGrowthPerHour({
        policy: 'light',
        coverage: 1,
      }), 1)
      assert.equal(resistanceGrowthPerHour({
        policy: 'normal',
        coverage: 1,
      }), 2)
      assert.equal(resistanceGrowthPerHour({
        policy: 'heavy',
        coverage: 1,
      }), 4)
      assert.equal(resistanceGrowthPerHour({
        policy: 'normal',
        coverage: 0.5,
      }), 2 + 5)
      assert.equal(resistanceGrowthPerHour({
        policy: 'light',
        coverage: 3,
      }), 1 - 1.5)
    })

    it('is clamped to 0–100', () => {
      assert.equal(advanceResistance({
        resistance: 95,
        growth_per_hour: 10,
        elapsed_ms: HOUR,
      }), 100)
      assert.equal(advanceResistance({
        resistance: 1,
        growth_per_hour: -5,
        elapsed_ms: HOUR,
      }), 0)
      assert.equal(advanceResistance({
        resistance: 10,
        growth_per_hour: 2,
        elapsed_ms: 3 * HOUR,
      }), 16)
    })
  })

  describe('sabotage', () => {
    it('kills max(0.5 %, resistance / 100 × 4 %) of the combat units per hour', () => {
      assert.equal(sabotageRatePerHour(0), 0.005)
      assert.equal(sabotageRatePerHour(50), 0.02)
      assert.equal(sabotageRatePerHour(100), 0.04)
    })

    it('carries the fraction over', () => {
      const first = sabotageLosses({
        combat_units: 100,
        resistance: 10,
        elapsed_ms: HOUR / 6,
        carry: 0,
      })
      assert.equal(first.losses, 0)
      assert.ok(first.carry > 0)
      let carry = first.carry
      let total = 0
      for (let tick = 0; tick < 5; tick++) {
        const next = sabotageLosses({
          combat_units: 100,
          resistance: 10,
          elapsed_ms: HOUR / 6,
          carry,
        })
        total += next.losses
        carry = next.carry
      }
      // 100 units × 0.5 % × 1 h = 0.5 unit: still nothing whole, then one unit within two hours.
      assert.equal(total, 0)
      const two_hours = sabotageLosses({
        combat_units: 100,
        resistance: 10,
        elapsed_ms: HOUR,
        carry,
      })
      assert.equal(two_hours.losses, 1)
    })

    it('takes the largest stacks first and spares carriers', () => {
      const taken = distributeSabotage([
        {
          code: TroopCode.LEGIONNAIRE,
          count: 10,
        },
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 50,
        },
        {
          code: TroopCode.WAR_MACHINE,
          count: 4,
        },
      ], 8)
      assert.deepEqual(taken, [
        7,
        0,
        1,
      ])
    })
  })

  describe('revolt', () => {
    it('boosts the militia by 1 + resistance / 100 and adds the hidden units', () => {
      assert.equal(insurgentMilitia({
        militia: 50,
        resistance: 100,
      }), 100)
      assert.equal(insurgentMilitia({
        militia: 50,
        resistance: 40,
      }), 70)
      assert.equal(insurgentPower({
        militia: 50,
        resistance: 0,
        hidden: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 2,
          },
        ],
      }), 50 * 24 + 2 * 26)
      assert.equal(REVOLT_COOLDOWN_MS, 12 * HOUR)
    })
  })

  describe('tribute', () => {
    const earnings = {
      plastic: 1,
      mushroom: 2,
      plasma: 0,
      water: 0.5,
    }

    it('takes the policy share of each tick\'s production, up to 24 h of it', () => {
      const cap = tributeCap({
        earnings_per_second: earnings,
        policy: 'normal',
      })
      assert.equal(cap.plastic, 0.25 * 86_400)
      const taken = splitTribute({
        produced: {
          plastic: 100,
          mushroom: 100,
          plasma: 0,
          water: 40,
        },
        tribute: {
          plastic: cap.plastic - 10,
          mushroom: 0,
          plasma: 0,
          water: 0,
        },
        cap,
        policy: 'normal',
      })
      assert.deepEqual(taken, {
        plastic: 10,
        mushroom: 25,
        plasma: 0,
        water: 10,
      })
      assert.equal(isTributeFull({
        tribute: cap,
        cap,
      }), true)
    })

    it('loads carriers in the 024 order up to their capacity', () => {
      const { taken, left } = takeTribute({
        tribute: {
          plastic: 300,
          mushroom: 300,
          plasma: 100,
          water: 100,
        },
        capacity: 500,
      })
      assert.deepEqual(taken, {
        plastic: 300,
        mushroom: 200,
        plasma: 0,
        water: 0,
      })
      assert.deepEqual(left, {
        plastic: 0,
        mushroom: 100,
        plasma: 100,
        water: 100,
      })
    })
  })
})
