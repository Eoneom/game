import {
  STARTING_MUSHROOM,
  STARTING_PLASTIC
} from '#core/city/constant'
import { CityError } from '#core/city/error'
import {
  IDLE_GATHER_CLOCK_REFRESH_MS,
  ResourcesService,
  type ResourceStockState
} from '#core/resources/service'
import type { Resource } from '#shared/resource'
import assert from 'assert'

describe('ResourcesService', () => {
  describe('randomResourceStockState', () => {
    it('respects inclusive bounds with fixed RNG', () => {
      const r = ResourcesService.randomResourceStockState({
        gather_at: 100,
        random: () => 0
      })
      assert.strictEqual(r.plastic, 0)
      assert.strictEqual(r.mushroom, 0)

      const r2 = ResourcesService.randomResourceStockState({
        gather_at: 100,
        random: () => 0.999999
      })
      assert.strictEqual(r2.plastic, STARTING_PLASTIC)
      assert.strictEqual(r2.mushroom, STARTING_MUSHROOM)
    })
  })

  describe('randomIntInclusive', () => {
    it('returns max when random approaches 1', () => {
      assert.strictEqual(ResourcesService.randomIntInclusive({
        max: 5,
        random: () => 0.999 
      }), 5)
    })
  })

  const base_state = {
    plastic: STARTING_PLASTIC,
    mushroom: STARTING_MUSHROOM,
    plasma: 0,
    water: 0,
    last_plastic_gather: 1_000,
    last_mushroom_gather: 1_000,
    last_plasma_gather: 1_000,
    last_water_gather: 1_000
  }

  describe('purchaseResourceStock', () => {
    it('throws when not enough', () => {
      assert.throws(() => ResourcesService.purchaseResourceStock({
        state: base_state,
        resource: {
          plastic: 999_999,
          mushroom: 0,
          plasma: 0
        }
      }), new RegExp(CityError.NOT_ENOUGH_RESOURCES))
    })

    it('deducts', () => {
      const next = ResourcesService.purchaseResourceStock({
        state: base_state,
        resource: {
          plastic: 10,
          mushroom: 20,
          plasma: 0
        }
      })
      assert.strictEqual(next.plastic, STARTING_PLASTIC - 10)
      assert.strictEqual(next.mushroom, STARTING_MUSHROOM - 20)
    })
  })

  describe('refundResourceStock', () => {
    it('adds resources', () => {
      const next = ResourcesService.refundResourceStock({
        state: base_state,
        resource: {
          plastic: 5,
          mushroom: 7,
          plasma: 3
        }
      })
      assert.strictEqual(next.plastic, STARTING_PLASTIC + 5)
      assert.strictEqual(next.mushroom, STARTING_MUSHROOM + 7)
      assert.strictEqual(next.plasma, 3)
    })
  })

  describe('gatherResourceStock', () => {
    const SECOND = 1000
    /** An instant on no particular grid, so the tests do not rely on the epoch lining up with a unit. */
    const T0 = 1_765_000_000_777
    const NO_RATE = {
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 0
    }
    const ROOMY = {
      plastic: 1_000_000_000,
      mushroom: 1_000_000_000
    }
    const stateAt = (time: number, amounts: Partial<ResourceStockState> = {}): ResourceStockState => ({
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 0,
      last_plastic_gather: time,
      last_mushroom_gather: time,
      last_plasma_gather: time,
      last_water_gather: time,
      ...amounts
    })

    /** Gathers at each interval in turn from `T0`, as a pulse does, and returns the last state and the elapsed time. */
    const pulses = ({
      earnings_per_second,
      intervals
    }: {
      earnings_per_second: Resource
      intervals: number[]
    }) => {
      let state = stateAt(T0)
      let at = T0
      for (const interval of intervals) {
        at += interval
        state = ResourcesService.gatherResourceStock({
          state,
          gather_at_time: at,
          earnings_per_second,
          warehouses_capacity: ROOMY
        }).next
      }
      return {
        state,
        seconds: (at - T0) / SECOND
      }
    }

    /** A fixed pseudo-random sequence of pulse intervals between `min` and `max` ms. */
    const irregular = ({
      count,
      min,
      max
    }: {
      count: number
      min: number
      max: number
    }): number[] => {
      let seed = 42
      return Array.from({ length: count }, () => {
        seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648
        return min + Math.floor(seed / 2_147_483_648 * (max - min))
      })
    }

    it.each([
      [
        'plasma 0.17/s, every 6 s',
        { plasma: 0.17 },
        Array<number>(1_000).fill(6 * SECOND)
      ],
      [
        'plastic 18.42/s, every 6 s',
        { plastic: 18.42 },
        Array<number>(1_000).fill(6 * SECOND)
      ],
      [
        'mushroom 21.62/s, every 5 s',
        { mushroom: 21.62 },
        Array<number>(1_000).fill(5 * SECOND)
      ],
      [
        'plastic 18.42/s and plasma 0.17/s, irregular pulses',
        {
          plastic: 18.42,
          plasma: 0.17
        },
        irregular({
          count: 1_000,
          min: 1,
          max: 9 * SECOND
        })
      ],
      [
        'water 0.05/s, irregular pulses',
        { water: 0.05 },
        irregular({
          count: 1_000,
          min: 1,
          max: 9 * SECOND
        })
      ]
    ])('carries the fraction of a unit over: %s credits floor(rate × elapsed) within one unit', (_, rates, intervals) => {
      const earnings_per_second = {
        ...NO_RATE,
        ...rates
      }
      const {
        state,
        seconds
      } = pulses({
        earnings_per_second,
        intervals
      })
      for (const resource of [
        'plastic',
        'mushroom',
        'plasma',
        'water'
      ] as const) {
        expect(Math.abs(state[resource] - Math.floor(earnings_per_second[resource] * seconds))).toBeLessThanOrEqual(1)
        expect(Number.isInteger(state[resource])).toBe(true)
      }
    })

    it('loses nothing at the measured production rates over an hour of 5-second pulses (fix of 2026-12-06)', () => {
      const earnings_per_second = {
        plastic: 18.42,
        mushroom: 21.62,
        plasma: 0.17,
        water: 0
      }
      const { state } = pulses({
        earnings_per_second,
        intervals: Array<number>(720).fill(5 * SECOND)
      })
      // The old rule (whole seconds, then whole units, the rest dropped) credited 18 + 21 + 0 per pulse here.
      expect(state.plastic).toBeGreaterThanOrEqual(Math.floor(18.42 * 3_600) - 1)
      expect(state.mushroom).toBeGreaterThanOrEqual(Math.floor(21.62 * 3_600) - 1)
      expect(state.plasma).toBeGreaterThanOrEqual(Math.floor(0.17 * 3_600) - 1)
    })

    it('credits whole units and moves the clock of a producing resource to the gather instant', () => {
      const {
        next,
        changed,
        write
      } = ResourcesService.gatherResourceStock({
        state: stateAt(0, {
          plastic: 100,
          mushroom: 50
        }),
        gather_at_time: 3 * SECOND,
        earnings_per_second: {
          ...NO_RATE,
          plastic: 1000,
          mushroom: 500
        },
        warehouses_capacity: ROOMY
      })
      expect(next.plastic).toBe(3_100)
      expect(next.mushroom).toBe(1_550)
      expect(next.last_plastic_gather).toBe(3 * SECOND)
      expect(next.last_mushroom_gather).toBe(3 * SECOND)
      expect(changed).toBe(true)
      expect(write).toBe(true)
    })

    it('keeps the clock while no whole unit is due, then credits the unit once it is', () => {
      const earnings_per_second = {
        ...NO_RATE,
        plasma: 0.17
      }
      const first = ResourcesService.gatherResourceStock({
        state: stateAt(0),
        gather_at_time: 5 * SECOND,
        earnings_per_second,
        warehouses_capacity: ROOMY
      })
      // 5 s × 0.17 = 0.85: nothing yet, and nothing to write.
      expect(first.next.plasma).toBe(0)
      expect(first.next.last_plasma_gather).toBe(0)
      expect(first.changed).toBe(false)
      expect(first.write).toBe(false)
      const second = ResourcesService.gatherResourceStock({
        state: first.next,
        gather_at_time: 10 * SECOND,
        earnings_per_second,
        warehouses_capacity: ROOMY
      })
      // 10 s × 0.17 = 1.7: one unit, and the 0.7 in progress carries over to the next gather.
      expect(second.next.plasma).toBe(1)
      expect(second.next.last_plasma_gather).toBe(10 * SECOND)
      const third = ResourcesService.gatherResourceStock({
        state: second.next,
        gather_at_time: 12 * SECOND,
        earnings_per_second,
        warehouses_capacity: ROOMY
      })
      // 12 s × 0.17 = 2.04: the second unit, although only 2 s passed since the last gather.
      expect(third.next.plasma).toBe(2)
    })

    it('floors a fractional rate to whole units (postgres integer stock)', () => {
      const { next } = ResourcesService.gatherResourceStock({
        state: stateAt(0),
        gather_at_time: 76_832 * SECOND,
        earnings_per_second: {
          ...NO_RATE,
          plastic: 0.1
        },
        warehouses_capacity: ROOMY
      })
      expect(next.plastic).toBe(7_683)
    })

    it('moves the clock of an idle resource, so a rate that starts later pays only for the time since', () => {
      const three_days = 3 * 24 * 3_600 * SECOND
      const idle = ResourcesService.gatherResourceStock({
        state: stateAt(0),
        gather_at_time: three_days,
        earnings_per_second: NO_RATE,
        warehouses_capacity: ROOMY
      })
      expect(idle.next.last_plasma_gather).toBe(three_days)
      expect(idle.next.last_water_gather).toBe(three_days)
      expect(idle.next.last_plastic_gather).toBe(three_days)
      expect(idle.changed).toBe(false)
      expect(idle.write).toBe(true)
      // The first Inducteur level: 60 s at 0.17/s, not three days.
      const producing = ResourcesService.gatherResourceStock({
        state: idle.next,
        gather_at_time: three_days + 60 * SECOND,
        earnings_per_second: {
          ...NO_RATE,
          plasma: 0.17
        },
        warehouses_capacity: ROOMY
      })
      expect(producing.next.plasma).toBe(Math.floor(60 * 0.17))
    })

    it('asks no write for idle clocks lagging by less than a minute, and one from a minute on', () => {
      const lagging = (lag: number) => ResourcesService.gatherResourceStock({
        state: stateAt(T0),
        gather_at_time: T0 + lag,
        earnings_per_second: NO_RATE,
        warehouses_capacity: ROOMY
      })
      expect(IDLE_GATHER_CLOCK_REFRESH_MS).toBe(60 * SECOND)
      expect(lagging(IDLE_GATHER_CLOCK_REFRESH_MS - 1).write).toBe(false)
      // The clock still follows the gather instant, for the reads and for a row written for another reason.
      expect(lagging(IDLE_GATHER_CLOCK_REFRESH_MS - 1).next.last_plasma_gather).toBe(T0 + IDLE_GATHER_CLOCK_REFRESH_MS - 1)
      expect(lagging(IDLE_GATHER_CLOCK_REFRESH_MS).write).toBe(true)
      expect(lagging(IDLE_GATHER_CLOCK_REFRESH_MS).changed).toBe(false)
    })

    it('treats a negative rate as idle', () => {
      const { next } = ResourcesService.gatherResourceStock({
        state: stateAt(0, { water: 10 }),
        gather_at_time: 120 * SECOND,
        earnings_per_second: {
          ...NO_RATE,
          water: -1
        },
        warehouses_capacity: ROOMY
      })
      expect(next.water).toBe(10)
      expect(next.last_water_gather).toBe(120 * SECOND)
    })

    it('gathers nothing and keeps every clock when the gather instant is before the last gather', () => {
      const state = stateAt(10 * SECOND, { plastic: 5 })
      const {
        next,
        changed,
        write
      } = ResourcesService.gatherResourceStock({
        state,
        gather_at_time: 5 * SECOND,
        earnings_per_second: {
          ...NO_RATE,
          plastic: 100
        },
        warehouses_capacity: ROOMY
      })
      expect(next).toEqual(state)
      expect(changed).toBe(false)
      expect(write).toBe(false)
    })

    it('a full warehouse gains nothing, but its clock moves so the time is not credited once room is made', () => {
      const {
        next,
        changed,
        write
      } = ResourcesService.gatherResourceStock({
        state: stateAt(0, { plastic: 10_000 }),
        gather_at_time: 10 * SECOND,
        earnings_per_second: {
          ...NO_RATE,
          plastic: 100
        },
        warehouses_capacity: {
          plastic: 10_000,
          mushroom: 10_000
        }
      })
      expect(next.plastic).toBe(10_000)
      expect(next.last_plastic_gather).toBe(10 * SECOND)
      expect(changed).toBe(false)
      expect(write).toBe(true)
    })

    it('fills a warehouse up to its capacity and loses the excess', () => {
      const warehouses_capacity = {
        plastic: 10_000,
        mushroom: 10_000
      }
      const earnings_per_second = {
        ...NO_RATE,
        plastic: 100
      }
      const filled = ResourcesService.gatherResourceStock({
        state: stateAt(0, { plastic: 9_990 }),
        gather_at_time: 10_500,
        earnings_per_second,
        warehouses_capacity
      })
      expect(filled.next.plastic).toBe(10_000)
      expect(filled.next.last_plastic_gather).toBe(10_500)
      expect(filled.changed).toBe(true)
      // Room is made: only the time since the fill is credited, the excess and its fraction are gone.
      const after_spend = ResourcesService.gatherResourceStock({
        state: {
          ...filled.next,
          plastic: 5_000
        },
        gather_at_time: 11_000,
        earnings_per_second,
        warehouses_capacity
      })
      expect(after_spend.next.plastic).toBe(5_050)
    })

    it('fills to the whole capacity with a fractional capacity or stock', () => {
      const { next } = ResourcesService.gatherResourceStock({
        state: stateAt(0, { plastic: 9_499.999999999998 }),
        gather_at_time: 10 * SECOND,
        earnings_per_second: {
          ...NO_RATE,
          plastic: 100
        },
        warehouses_capacity: {
          plastic: 10_000.000000000002,
          mushroom: 10_000
        }
      })
      expect(Number.isInteger(next.plastic)).toBe(true)
      expect(next.plastic).toBeLessThanOrEqual(10_000)
    })

    it('never shrinks a stock already above warehouse capacity (slice 035)', () => {
      const {
        next,
        changed,
        write
      } = ResourcesService.gatherResourceStock({
        state: stateAt(0, {
          plastic: 12_000,
          mushroom: 500
        }),
        gather_at_time: 10 * SECOND,
        earnings_per_second: {
          ...NO_RATE,
          plastic: 100,
          mushroom: 100
        },
        warehouses_capacity: {
          plastic: 10_000,
          mushroom: 10_000
        }
      })
      expect(next.plastic).toBe(12_000)
      expect(next.last_plastic_gather).toBe(10 * SECOND)
      expect(next.mushroom).toBe(1_500)
      expect(changed).toBe(true)
      expect(write).toBe(true)
    })

    it('gathers plasma and water without warehouse cap (slice 035)', () => {
      const { next } = ResourcesService.gatherResourceStock({
        state: stateAt(0, {
          plasma: 10_000,
          water: 50_000
        }),
        gather_at_time: 100 * SECOND,
        earnings_per_second: {
          ...NO_RATE,
          plasma: 100,
          water: 0.05
        },
        warehouses_capacity: {
          plastic: 1,
          mushroom: 1,
          water: 0
        }
      })
      expect(next.plasma).toBe(20_000)
      expect(next.water).toBe(50_005)
    })

    it('normalizeResourceStockState floors resource columns', () => {
      const normalized = ResourcesService.normalizeResourceStockState({
        ...stateAt(1),
        plastic: 7683.199999999998,
        mushroom: 12.9,
        plasma: 3.1,
        water: 0.5
      })
      expect(normalized.plastic).toBe(7_683)
      expect(normalized.mushroom).toBe(12)
      expect(normalized.plasma).toBe(3)
      expect(normalized.water).toBe(0)
    })
  })

  describe('computeWarehouseFullInSeconds', () => {
    it('returns 0 when no space remains', () => {
      expect(ResourcesService.computeWarehouseFullInSeconds({
        space_remaining: 0,
        earnings_per_second: 5,
      })).toBe(0)
    })

    it('returns 0 when space remains but earnings are zero', () => {
      expect(ResourcesService.computeWarehouseFullInSeconds({
        space_remaining: 100,
        earnings_per_second: 0,
      })).toBe(0)
    })

    it('returns 0 when space remains but earnings are negative', () => {
      expect(ResourcesService.computeWarehouseFullInSeconds({
        space_remaining: 100,
        earnings_per_second: -1,
      })).toBe(0)
    })

    it('returns seconds until full when space and earnings are positive', () => {
      expect(ResourcesService.computeWarehouseFullInSeconds({
        space_remaining: 100,
        earnings_per_second: 2,
      })).toBe(50)
    })

    it('clamps negative space_remaining to 0', () => {
      expect(ResourcesService.computeWarehouseFullInSeconds({
        space_remaining: -10,
        earnings_per_second: 2,
      })).toBe(0)
    })
  })
})
