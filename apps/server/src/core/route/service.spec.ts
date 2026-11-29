import {
  ROUTE_INTERVAL_MAX_MS,
  ROUTE_INTERVAL_MIN_MS,
} from '#core/route/constant'
import { RouteError } from '#core/route/error'
import {
  NO_ROUTE_AMOUNTS,
  RouteService,
} from '#core/route/service'
import type { RouteCargo } from '#core/route/type'
import { TroopCode } from '#core/troop/constant/code'

const cargo = (amounts: Partial<Record<keyof RouteCargo, [number, number]>>): RouteCargo => ({
  plastic: {
    amount: amounts.plastic?.[0] ?? 0,
    reserve: amounts.plastic?.[1] ?? 0,
  },
  mushroom: {
    amount: amounts.mushroom?.[0] ?? 0,
    reserve: amounts.mushroom?.[1] ?? 0,
  },
  plasma: {
    amount: amounts.plasma?.[0] ?? 0,
    reserve: amounts.plasma?.[1] ?? 0,
  },
  water: {
    amount: amounts.water?.[0] ?? 0,
    reserve: amounts.water?.[1] ?? 0,
  },
})

const stock = (values: Partial<Record<'plastic' | 'mushroom' | 'plasma' | 'water', number>>) => ({
  ...NO_ROUTE_AMOUNTS,
  ...values,
})

describe('RouteService (slice 061)', () => {
  describe('definition', () => {
    it('names a route « Origine → Destination » by default, within 40 characters', () => {
      expect(RouteService.defaultName({
        origin: 'Avant-poste',
        destination: 'Alpha',
      })).toBe('Avant-poste → Alpha')
      expect(RouteService.defaultName({
        origin: 'A'.repeat(30),
        destination: 'B'.repeat(30),
      })).toHaveLength(40)
      expect(RouteService.assertName('  Ravitaillement  ')).toBe('Ravitaillement')
      expect(RouteService.assertName('')).toBeNull()
      expect(() => RouteService.assertName('x'.repeat(41))).toThrow(RouteError.INVALID_NAME)
    })

    it('reads a cargo with optional resources and needs one amount above 0', () => {
      expect(RouteService.assertCargo({ plastic: { amount: 1_000 } })).toEqual(cargo({
        plastic: [
          1_000,
          0 
        ] 
      }))
      expect(() => RouteService.assertCargo({
        plastic: {
          amount: 0,
          reserve: 50 
        } 
      })).toThrow(RouteError.INVALID_CARGO)
      expect(() => RouteService.assertCargo({ plastic: { amount: -1 } })).toThrow(RouteError.INVALID_CARGO)
      expect(() => RouteService.assertCargo({ plastic: { amount: 1.5 } })).toThrow(RouteError.INVALID_CARGO)
    })

    it('bounds the departure rules', () => {
      expect(RouteService.assertRule({
        kind: 'interval',
        every_ms: ROUTE_INTERVAL_MIN_MS,
      })).toEqual({
        kind: 'interval',
        every_ms: ROUTE_INTERVAL_MIN_MS,
      })
      expect(() => RouteService.assertRule({
        kind: 'interval',
        every_ms: ROUTE_INTERVAL_MIN_MS - 1,
      })).toThrow(RouteError.INVALID_RULE)
      expect(() => RouteService.assertRule({
        kind: 'interval',
        every_ms: ROUTE_INTERVAL_MAX_MS + 1,
      })).toThrow(RouteError.INVALID_RULE)
      expect(() => RouteService.assertRule({
        kind: 'origin_fill',
        percent: 9,
      })).toThrow(RouteError.INVALID_RULE)
      expect(RouteService.assertRule({
        kind: 'destination_below',
        resource: 'water',
        amount: 500,
      }).kind).toBe('destination_below')
      expect(() => RouteService.assertRule({
        kind: 'destination_below',
        resource: 'gold',
        amount: 500,
      })).toThrow(RouteError.INVALID_RULE)
    })

    it('assigns carrier-role units only, guild carriers included, merged per code', () => {
      expect(RouteService.assertCarriers([
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 2,
        },
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 1,
        },
        {
          code: TroopCode.HAULERS_MEGAHAULER,
          count: 1,
        },
      ])).toEqual([
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 3,
        },
        {
          code: TroopCode.HAULERS_MEGAHAULER,
          count: 1,
        },
      ])
      expect(() => RouteService.assertCarriers([
        {
          code: TroopCode.LEGIONNAIRE,
          count: 1,
        },
      ])).toThrow(RouteError.CARRIERS_UNAVAILABLE)
      expect(() => RouteService.assertCarriers([])).toThrow(RouteError.CARRIERS_UNAVAILABLE)
    })

    it('allows outpost → own or ally city, city → own city, own outpost or ally city', () => {
      const allowed = [
        [
          'outpost',
          'city',
          'self' 
        ],
        [
          'outpost',
          'city',
          'ally' 
        ],
        [
          'city',
          'city',
          'self' 
        ],
        [
          'city',
          'outpost',
          'self' 
        ],
        [
          'city',
          'city',
          'ally' 
        ],
      ] as const
      for (const [
        origin_kind,
        destination_kind,
        relation,
      ] of allowed) {
        expect(() => RouteService.assertDestination({
          origin_kind,
          destination_kind,
          relation,
          same_place: false,
        })).not.toThrow()
      }
      expect(() => RouteService.assertDestination({
        origin_kind: 'outpost',
        destination_kind: 'outpost',
        relation: 'self',
        same_place: false,
      })).toThrow(RouteError.INVALID_DESTINATION)
      expect(() => RouteService.assertDestination({
        origin_kind: 'city',
        destination_kind: 'city',
        relation: 'other',
        same_place: false,
      })).toThrow(RouteError.NOT_ALLY)
      expect(() => RouteService.assertDestination({
        origin_kind: 'city',
        destination_kind: 'city',
        relation: 'self',
        same_place: true,
      })).toThrow(RouteError.INVALID_DESTINATION)
    })

    it('refuses water toward an outpost, in the cargo or as a threshold', () => {
      expect(() => RouteService.assertNoWaterToOutpost({
        cargo: cargo({
          water: [
            10,
            0 
          ] 
        }),
        rule: {
          kind: 'interval',
          every_ms: ROUTE_INTERVAL_MIN_MS,
        },
        destination_kind: 'outpost',
      })).toThrow(RouteError.WATER_TO_OUTPOST)
      expect(() => RouteService.assertNoWaterToOutpost({
        cargo: cargo({
          plastic: [
            10,
            0 
          ] 
        }),
        rule: {
          kind: 'destination_below',
          resource: 'water',
          amount: 10,
        },
        destination_kind: 'outpost',
      })).toThrow(RouteError.WATER_TO_OUTPOST)
      expect(() => RouteService.assertNoWaterToOutpost({
        cargo: cargo({
          water: [
            10,
            0 
          ] 
        }),
        rule: {
          kind: 'interval',
          every_ms: ROUTE_INTERVAL_MIN_MS,
        },
        destination_kind: 'city',
      })).not.toThrow()
    })

    it('checks one full trip against the carriers capacity (transport weights)', () => {
      const carriers = [
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 1,
        },
      ]
      expect(() => RouteService.assertCapacity({
        cargo: cargo({
          plastic: [
            8_000,
            0 
          ],
          plasma: [
            20,
            0 
          ],
        }),
        carriers,
      })).not.toThrow()
      expect(() => RouteService.assertCapacity({
        cargo: cargo({
          plastic: [
            8_000,
            0 
          ],
          water: [
            1_001,
            0 
          ],
        }),
        carriers,
      })).toThrow(RouteError.CAPACITY_EXCEEDED)
      expect(() => RouteService.assertCapacity({
        cargo: cargo({
          plastic: [
            10_500,
            0 
          ] 
        }),
        carriers,
        carrier_capacity_multiplier: 1.1,
      })).not.toThrow()
    })
  })

  describe('departures', () => {
    it('sends min(amount, stock − reserve) per resource, never negative', () => {
      expect(RouteService.computeSend({
        cargo: cargo({
          plastic: [
            5_000,
            1_000 
          ],
          mushroom: [
            5_000,
            0 
          ],
          plasma: [
            50,
            100 
          ],
        }),
        stock: stock({
          plastic: 3_000,
          mushroom: 9_000,
          plasma: 80,
        }),
      })).toEqual({
        send: {
          plastic: 2_000,
          mushroom: 5_000,
          plasma: 0,
          water: 0,
        },
        skip: null,
      })
    })

    it('skips with « Réserve atteinte » when the reserve holds everything, « Rien à transporter » on empty stock', () => {
      expect(RouteService.computeSend({
        cargo: cargo({
          plastic: [
            5_000,
            1_000 
          ] 
        }),
        stock: stock({ plastic: 800 }),
      }).skip).toBe('reserve_reached')
      expect(RouteService.computeSend({
        cargo: cargo({
          plastic: [
            5_000,
            0 
          ] 
        }),
        stock: stock({}),
      }).skip).toBe('nothing_to_carry')
    })

    it('counts an interval from the last departure, at once for a route that never left', () => {
      const rule = {
        kind: 'interval' as const,
        every_ms: 3_600_000,
      }
      const base = {
        rule,
        interval_ms: 3_600_000,
        origin_fill: null,
        destination_stock: null,
      }
      expect(RouteService.ruleHolds({
        ...base,
        at: 1_000,
        last_departure_at: null,
      })).toBe(true)
      expect(RouteService.ruleHolds({
        ...base,
        at: 3_599_999 + 10,
        last_departure_at: 10,
      })).toBe(false)
      expect(RouteService.ruleHolds({
        ...base,
        at: 3_600_010,
        last_departure_at: 10,
      })).toBe(true)
    })

    it('reads both thresholds: origin fill and destination stock', () => {
      expect(RouteService.originFillPercent({
        stock: stock({
          plastic: 2_000,
          mushroom: 9_000,
        }),
        capacity: {
          plastic: 10_000,
          mushroom: 10_000,
        },
      })).toBe(90)
      const fill = {
        kind: 'origin_fill' as const,
        percent: 80,
      }
      expect(RouteService.ruleHolds({
        rule: fill,
        at: 0,
        last_departure_at: null,
        interval_ms: 0,
        origin_fill: 79.9,
        destination_stock: null,
      })).toBe(false)
      expect(RouteService.ruleHolds({
        rule: fill,
        at: 0,
        last_departure_at: null,
        interval_ms: 0,
        origin_fill: 80,
        destination_stock: null,
      })).toBe(true)
      const below = {
        kind: 'destination_below' as const,
        resource: 'mushroom' as const,
        amount: 5_000,
      }
      expect(RouteService.ruleHolds({
        rule: below,
        at: 0,
        last_departure_at: null,
        interval_ms: 0,
        origin_fill: null,
        destination_stock: stock({ mushroom: 4_999 }),
      })).toBe(true)
      expect(RouteService.ruleHolds({
        rule: below,
        at: 0,
        last_departure_at: null,
        interval_ms: 0,
        origin_fill: null,
        destination_stock: stock({ mushroom: 5_000 }),
      })).toBe(false)
    })

    it('trims a load to a smaller capacity, whole units, resource order', () => {
      expect(RouteService.fitToCapacity({
        send: {
          plastic: 6_000,
          mushroom: 6_000,
          plasma: 10,
          water: 0,
        },
        capacity: 10_000,
      })).toEqual({
        plastic: 6_000,
        mushroom: 4_000,
        plasma: 0,
        water: 0,
      })
    })

    it('gives about the trips per day of an interval', () => {
      expect(RouteService.tripsPerDay(6 * 3_600_000)).toBe(4)
    })
  })

  describe('carriers', () => {
    it('caps assigned counts by what is available and drops empty codes', () => {
      expect(RouteService.reconcileCarriers({
        assigned: [
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 5,
          },
          {
            code: TroopCode.HAULERS_MEGAHAULER,
            count: 1,
          },
        ],
        available: [
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 3,
          },
        ],
      })).toEqual({
        carriers: [
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 3,
          },
        ],
        changed: true,
      })
      expect(RouteService.reconcileCarriers({
        assigned: [
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 2,
          },
        ],
        available: [
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 3,
          },
        ],
      }).changed).toBe(false)
    })
  })
})
