import { BuildingCode } from '#core/building/constant/code'
import { DefenseCode } from '#core/defense/constant/code'
import { FactionCode } from '#core/faction/constant/code'
import {
  affordableUnits,
  combatUnitCount,
  pickCombatUnit,
} from '#core/player/system/goal/army'
import type { ChainLevels } from '#core/player/system/goal/chain'
import {
  defenseFillRatio,
  planSystemDefenseBuild,
  recentThreats,
} from '#core/player/system/goal/defense'
import {
  gameHoursMs,
  rosterFor,
} from '#core/player/system/goal/roster'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'

/** Every building and technology at a high level: everything is unlocked. */
const ALL_UNLOCKED: ChainLevels = {
  building: Object.fromEntries(Object.values(BuildingCode).map(code => [ code, 50 ])),
  technology: Object.fromEntries(Object.values(TechnologyCode).map(code => [ code, 50 ])),
}
const NOTHING_BUILT: ChainLevels = {
  building: {},
  technology: {},
}

const cost = (plastic: number, mushroom = 0, plasma = 0, water = 0) => ({
  plastic,
  mushroom,
  plasma,
  water,
})

const RICH = cost(1_000_000, 1_000_000, 1_000_000, 1_000_000)
const UNIT_COSTS = {
  [DefenseCode.RAMPART]: cost(100),
  [DefenseCode.TURRET]: cost(100, 50),
  [DefenseCode.MINEFIELD]: cost(20, 0, 10),
}

describe('AI fortification batch (slice 029 policy kept by 058)', () => {
  const plan = (overrides: Partial<Parameters<typeof planSystemDefenseBuild>[0]> = {}) => planSystemDefenseBuild({
    capacity: 100,
    queued_points: 0,
    defenses: [],
    fill_ratio: 0.5,
    attacked_recently: false,
    levels: ALL_UNLOCKED,
    stock: RICH,
    unit_costs: UNIT_COSTS,
    ...overrides,
  })

  it('builds nothing when the capacity is full', () => {
    expect(plan({
      capacity: 10,
      defenses: [
        {
          code: DefenseCode.RAMPART,
          count: 10,
        },
      ],
    })).toBeNull()
    expect(plan({
      capacity: 10,
      queued_points: 10,
    })).toBeNull()
  })

  it('fills the rampart / turret mix up to the fill ratio, the furthest behind first', () => {
    // 50 points wanted: 25 of ramparts (1 point each) and 25 of turrets (2 points each).
    expect(plan()).toEqual({
      code: DefenseCode.RAMPART,
      count: 25,
    })
    expect(plan({
      defenses: [
        {
          code: DefenseCode.RAMPART,
          count: 20,
        },
      ],
    })).toEqual({
      code: DefenseCode.TURRET,
      count: 13,
    })
  })

  it('keeps the batch within the room left under the target and half the stock', () => {
    expect(plan({
      defenses: [
        {
          code: DefenseCode.RAMPART,
          count: 10,
        },
      ],
      queued_points: 30,
    })).toEqual({
      code: DefenseCode.TURRET,
      count: 5,
    })
    // Half of 1 000 plastic at 100 a rampart: 5.
    expect(plan({ stock: cost(1_000, 1_000) })).toEqual({
      code: DefenseCode.RAMPART,
      count: 5,
    })
  })

  it('skips a defense the city cannot build or has no price for', () => {
    expect(plan({ levels: NOTHING_BUILT })).toBeNull()
    expect(plan({
      unit_costs: { [DefenseCode.TURRET]: UNIT_COSTS[DefenseCode.TURRET] },
    })).toEqual({
      code: DefenseCode.TURRET,
      count: 13,
    })
    expect(plan({ stock: cost(0) })).toBeNull()
  })

  it('lays minefields once the mix stands, only after a recent attack', () => {
    const mix = [
      {
        code: DefenseCode.RAMPART,
        count: 25,
      },
      {
        code: DefenseCode.TURRET,
        count: 13,
      },
    ]
    expect(plan({ defenses: mix })).toBeNull()
    expect(plan({
      defenses: mix,
      attacked_recently: true,
    })).toEqual({
      code: DefenseCode.MINEFIELD,
      count: 10,
    })
    expect(plan({
      defenses: mix,
      attacked_recently: true,
      capacity: 55,
    })).toEqual({
      code: DefenseCode.MINEFIELD,
      count: 4,
    })
  })

  it('keeps the attacks of the last 7 game days, newest first', () => {
    const now = gameHoursMs(24 * 30)
    const threat = (seen_at: number) => ({
      attacker_name: 'Raider',
      target: 'city',
      strength: 1,
      seen_at,
      is_horde: false,
    }) as never
    expect(recentThreats([
      threat(now - gameHoursMs(24 * 8)),
      threat(now - 10),
      threat(now - 5),
    ], now).map(entry => (entry as { seen_at: number }).seen_at)).toEqual([ now - 5, now - 10 ])
  })

  it('raises the fill ratio to cover the strongest threat, within the capacity', () => {
    expect(defenseFillRatio({
      base_ratio: 0.3,
      capacity: 0,
      strongest_threat_value: 100,
      value_per_point: 1,
    })).toBe(0.3)
    expect(defenseFillRatio({
      base_ratio: 0.3,
      capacity: 100,
      strongest_threat_value: 50,
      value_per_point: 1,
    })).toBeCloseTo(0.6)
    expect(defenseFillRatio({
      base_ratio: 0.3,
      capacity: 100,
      strongest_threat_value: 10_000,
      value_per_point: 1,
    })).toBe(1)
  })
})

describe('AI recruitment helpers (slice 058)', () => {
  it('counts the units a budget pays for, capped', () => {
    expect(affordableUnits(cost(1_000, 100), cost(100, 30), 50)).toBe(3)
    expect(affordableUnits(cost(1_000, 100), cost(100), 4)).toBe(4)
    expect(affordableUnits(cost(0), cost(100), 4)).toBe(0)
    expect(affordableUnits(cost(10), cost(0), -1)).toBe(0)
  })

  it('counts only combat units', () => {
    expect(combatUnitCount({
      [TroopCode.LEGIONNAIRE]: 4,
      [TroopCode.EXPLORER]: 9,
      [TroopCode.HAULER]: undefined,
    })).toBe(4)
  })

  it('picks the unlocked tier furthest below its share of the army', () => {
    const { combat } = rosterFor(FactionCode.THE_TECHNOLOGICAL_SINGULARITY)
    expect(combat.length).toBeGreaterThan(1)
    expect(pickCombatUnit({
      combat_roster: combat,
      levels: NOTHING_BUILT,
      army: {},
    })).toBeNull()
    // An empty army: the lowest tier has the biggest wanted share.
    expect(pickCombatUnit({
      combat_roster: combat,
      levels: ALL_UNLOCKED,
      army: {},
    })).toBe(combat[0])
    // Only lowest-tier units: the second tier is the furthest behind.
    expect(pickCombatUnit({
      combat_roster: combat,
      levels: ALL_UNLOCKED,
      army: { [combat[0]]: 100 },
    })).toBe(combat[1])
  })
})
