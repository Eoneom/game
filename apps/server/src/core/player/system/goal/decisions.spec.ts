import assert from 'assert'
import {
  testAiCity,
  testKnownCell,
} from '#app/test-support/ai-state'
import { BuildingCode } from '#core/building/constant/code'
import { ExchangeResource } from '#core/exchange/value/resource'
import { ExchangeSide } from '#core/exchange/value/side'
import { FactionCode } from '#core/faction/constant/code'
import {
  getSystemAiProfile,
  SystemAiProfileId,
} from '#core/player/system/ai-profile'
import {
  carriersForLoot,
  isFairTarget,
  needsSpyReport,
  scoreRaid,
} from '#core/player/system/goal/attack'
import {
  escortSize,
  isGrowingCity,
  nextBuildOrderItem,
  pickCitySite,
  pickEscort,
} from '#core/player/system/goal/city'
import {
  defenseFillRatio,
  reactToAttack,
  recentThreats,
} from '#core/player/system/goal/defense'
import { NEUTRAL_DEFICITS } from '#core/player/system/goal/deficit'
import {
  armyPower,
  outpostTarget,
  pacingTargets,
} from '#core/player/system/goal/pacing'
import { gameHoursMs } from '#core/player/system/goal/roster'
import {
  caravanLots,
  decideTradeOrder,
  ordersToRenew,
} from '#core/player/system/goal/trade'
import type { AiKnownSettlement } from '#core/player/system/goal/type'
import { TroopCode } from '#core/troop/constant/code'
import { Terrain } from '#core/world/value/terrain'

const DAY = gameHoursMs(24)

describe('city sites, escort and build order (slice 058 §3)', () => {
  it('picks a livable explored site 8–20 steps away, richer with a water source and a road, away from enemies', () => {
    const site = pickCitySite([
      testKnownCell({
        x: 1,
        steps: 5,
        plastic: 2,
      }),
      testKnownCell({
        x: 2,
        steps: 12,
        terrain: Terrain.MOUNTAIN,
        plastic: 2,
      }),
      testKnownCell({
        x: 3,
        steps: 12,
        plastic: 2,
        enemy_steps: 6,
      }),
      testKnownCell({
        x: 4,
        steps: 12,
      }),
      testKnownCell({
        x: 5,
        steps: 15,
        water_near: true,
        road_near: true,
      }),
    ], NEUTRAL_DEFICITS)

    assert.strictEqual(site?.cell.x, 5)
  })

  it('never picks a site on another player territory and scores a partly claimed diamond lower (slice 065)', () => {
    assert.strictEqual(pickCitySite([
      testKnownCell({
        x: 1,
        steps: 12,
        plastic: 3,
        claimed_by_other: true,
      }),
    ], NEUTRAL_DEFICITS), null)

    const full = testKnownCell({
      x: 2,
      steps: 12,
    })
    const half = testKnownCell({
      x: 3,
      steps: 12,
      plastic: 1.5,
      territory_share: 0.5,
    })
    const scored = pickCitySite([ half ], NEUTRAL_DEFICITS)
    const unscaled = pickCitySite([
      {
        ...half,
        territory_share: 1,
      },
    ], NEUTRAL_DEFICITS)
    assert.ok(scored && unscaled)
    assert.strictEqual(scored.score, unscaled.score * 0.5)
    assert.strictEqual(pickCitySite([
      half,
      full,
    ], NEUTRAL_DEFICITS)?.cell.x, 2)
  })

  it('escorts with 30 % of the idle combat units, at least 5', () => {
    assert.strictEqual(escortSize(4), 5)
    assert.strictEqual(escortSize(40), 12)
    assert.deepStrictEqual(pickEscort({
      [TroopCode.PRIME_UNIT]: 3,
      [TroopCode.WAR_MACHINE]: 4,
      [TroopCode.HAULER]: 9,
    }, 5), [
      {
        code: TroopCode.WAR_MACHINE,
        count: 4,
      },
      {
        code: TroopCode.PRIME_UNIT,
        count: 1,
      },
    ])
    assert.strictEqual(pickEscort({ [TroopCode.PRIME_UNIT]: 3 }, 5), null)
  })

  it('follows the build order (recycling 5, mushroom 5, solar 4, warehouses 3, cloning factory 3) in a young city', () => {
    const young = testAiCity({
      is_capital: false,
      founded_at: 0,
      levels: {
        [BuildingCode.RECYCLING_PLANT]: 5,
        [BuildingCode.MUSHROOM_FARM]: 5,
        [BuildingCode.SOLAR_PANEL]: 4,
        [BuildingCode.PLASTIC_WAREHOUSE]: 3,
        [BuildingCode.MUSHROOM_WAREHOUSE]: 2,
        [BuildingCode.CLONING_FACTORY]: 0,
      },
    })

    assert.deepStrictEqual(nextBuildOrderItem(young), {
      building: BuildingCode.MUSHROOM_WAREHOUSE,
      level: 3,
    })
    assert.strictEqual(isGrowingCity(young, 10 * DAY), true)
    assert.strictEqual(isGrowingCity(testAiCity(), 0), false)
  })
})

describe('Bourse decisions (slice 058 §4)', () => {
  const market = {
    last_price: { [ExchangeResource.PLASTIC]: 12 },
    best_bid: {},
    best_ask: {},
    orders: [],
  }
  const base = {
    stock: {
      plastic: 90_000,
      mushroom: 10_000,
      plasma: 0,
      water: 10_000,
    },
    capacity: {
      plastic: 100_000,
      mushroom: 100_000,
    },
    needs: {
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 0,
    },
    open_orders_in_city: 0,
    trading_post_level: 2,
    orders: [],
    market,
    default_prices: getSystemAiProfile(SystemAiProfileId.SINGULARITY_DEFAULT).default_prices,
    blocked_since: {},
    now: 10 * DAY,
  }

  it('sells a few lots of a surplus above 70 % of the warehouse at the last price, then at the best bid', () => {
    assert.deepStrictEqual(decideTradeOrder(base), {
      side: ExchangeSide.SELL,
      resource: ExchangeResource.PLASTIC,
      lots: 20,
      price: 12,
    })
    assert.strictEqual(decideTradeOrder({
      ...base,
      market: {
        ...market,
        best_bid: { [ExchangeResource.PLASTIC]: 15 },
      },
    })?.price, 15)
  })

  it('does not sell what the goals need within 6 h, nor more than 30 % of the stock', () => {
    assert.strictEqual(decideTradeOrder({
      ...base,
      needs: {
        ...base.needs,
        plastic: 90_000,
      },
    }), null)
    const committed = {
      id: 'o',
      city_id: 'c',
      side: ExchangeSide.SELL,
      resource: ExchangeResource.PLASTIC,
      lots: 270,
      filled_lots: 0,
      price: 12,
      created_at: 10 * DAY,
    }
    assert.strictEqual(decideTradeOrder({
      ...base,
      orders: [ committed ],
    }), null)
  })

  it('buys a deficit that blocked the top goal for 2 h at up to 110 % of the last price, within 30 % of the water', () => {
    const decision = decideTradeOrder({
      ...base,
      stock: {
        ...base.stock,
        plastic: 1_000,
      },
      needs: {
        ...base.needs,
        plastic: 5_000,
      },
      blocked_since: { [ExchangeResource.PLASTIC]: 10 * DAY - gameHoursMs(3) },
    })

    assert.deepStrictEqual(decision, {
      side: ExchangeSide.BUY,
      resource: ExchangeResource.PLASTIC,
      lots: 40,
      price: 13,
    })
    assert.strictEqual(decideTradeOrder({
      ...base,
      stock: {
        ...base.stock,
        plastic: 1_000,
      },
      needs: {
        ...base.needs,
        plastic: 5_000,
      },
      blocked_since: { [ExchangeResource.PLASTIC]: 10 * DAY - gameHoursMs(1) },
    }), null)
  })

  it('holds at most 2 open orders per city (and the trading post level), renews orders after 12 h', () => {
    assert.strictEqual(decideTradeOrder({
      ...base,
      open_orders_in_city: 2,
      trading_post_level: 5,
    }), null)
    assert.strictEqual(decideTradeOrder({
      ...base,
      open_orders_in_city: 1,
      trading_post_level: 1,
    }), null)
    assert.strictEqual(decideTradeOrder({
      ...base,
      trading_post_level: 0,
    }), null)
    const old = {
      id: 'old',
      city_id: 'c',
      side: ExchangeSide.SELL,
      resource: ExchangeResource.PLASTIC,
      lots: 1,
      filled_lots: 0,
      price: 10,
      created_at: 10 * DAY - gameHoursMs(13),
    }
    assert.deepStrictEqual(ordersToRenew([
      old,
      {
        ...old,
        id: 'new',
        created_at: 10 * DAY,
      },
    ], 10 * DAY).map(order => order.id), [ 'old' ])
  })

  it('sells whole lots of a surplus to a caravan', () => {
    assert.strictEqual(caravanLots({
      ...base,
      resource: ExchangeResource.PLASTIC,
      lots_left: 7,
    }), 7)
    assert.strictEqual(caravanLots({
      ...base,
      resource: ExchangeResource.MUSHROOM,
      lots_left: 7,
    }), 0)
  })
})

describe('defense (slice 058 §5)', () => {
  const attackers = [
    {
      code: TroopCode.LEGIONNAIRE,
      count: 40,
    },
  ]

  it('holds when the garrison wins, reinforces when another city turns the battle, evacuates otherwise', () => {
    const common = {
      attackers,
      defenses: [],
      target_kind: 'city' as const,
      faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
    }
    assert.strictEqual(reactToAttack({
      ...common,
      garrison: [
        {
          code: TroopCode.WAR_MACHINE,
          count: 200,
        },
      ],
      reinforcement: null,
      can_evacuate: true,
    }), 'hold')
    assert.strictEqual(reactToAttack({
      ...common,
      garrison: [
        {
          code: TroopCode.WAR_MACHINE,
          count: 5,
        },
      ],
      reinforcement: [
        {
          code: TroopCode.WAR_MACHINE,
          count: 200,
        },
      ],
      can_evacuate: true,
    }), 'reinforce')
    assert.strictEqual(reactToAttack({
      ...common,
      garrison: [
        {
          code: TroopCode.WAR_MACHINE,
          count: 5,
        },
      ],
      reinforcement: null,
      can_evacuate: true,
    }), 'evacuate')
    assert.strictEqual(reactToAttack({
      ...common,
      garrison: [],
      reinforcement: null,
      can_evacuate: false,
    }), 'accept')
  })

  it('sizes the defense target on the strongest attack of 7 days × 1.2, the base ratio without threats', () => {
    assert.strictEqual(defenseFillRatio({
      base_ratio: 0.5,
      capacity: 100,
      strongest_threat_value: 0,
      value_per_point: 1200,
    }), 0.5)
    assert.strictEqual(defenseFillRatio({
      base_ratio: 0.25,
      capacity: 100,
      strongest_threat_value: 60_000,
      value_per_point: 1200,
    }), 0.6)
    assert.strictEqual(defenseFillRatio({
      base_ratio: 0.25,
      capacity: 100,
      strongest_threat_value: 600_000,
      value_per_point: 1200,
    }), 1)
  })

  it('keeps the attacks of the last 7 game days', () => {
    const threat = {
      movement_id: 'a',
      attacker_player_id: 'p',
      attacker_name: 'P',
      origin: null,
      target: {
        x: 1,
        y: 1,
      },
      target_kind: 'city' as const,
      target_id: 'c',
      strength: 1,
      arrive_at: 0,
      seen_at: 0,
      is_horde: false,
    }
    assert.deepStrictEqual(recentThreats([
      threat,
      {
        ...threat,
        movement_id: 'b',
        seen_at: 9 * DAY,
      },
    ], 10 * DAY).map(entry => entry.movement_id), [ 'b' ])
  })
})

describe('attacks (slice 058 §6)', () => {
  const target: AiKnownSettlement = {
    kind: 'outpost',
    id: 't',
    player_id: 'h',
    player_name: 'H',
    faction_code: FactionCode.THE_CONFEDERATION,
    is_human: true,
    coordinates: {
      x: 1,
      y: 1,
    },
    distance: 10,
    owner_score: 100,
    owner_created_at: 0,
    intel: null,
  }

  it('keeps fair targets only: score ≥ 50 % of the AI\'s, older than 3 days, except a strike back', () => {
    assert.strictEqual(isFairTarget({
      target,
      own_score: 150,
      now: 10 * DAY,
      strike_back: false,
    }), true)
    assert.strictEqual(isFairTarget({
      target,
      own_score: 300,
      now: 10 * DAY,
      strike_back: false,
    }), false)
    assert.strictEqual(isFairTarget({
      target: {
        ...target,
        owner_created_at: 9 * DAY,
      },
      own_score: 100,
      now: 10 * DAY,
      strike_back: false,
    }), false)
    assert.strictEqual(isFairTarget({
      target,
      own_score: 1000,
      now: 10 * DAY,
      strike_back: true,
    }), true)
  })

  it('wants a spy report younger than 6 h, then scores the raid on the reported garrison and stock', () => {
    assert.strictEqual(needsSpyReport(target, 10 * DAY), true)
    const spied = {
      ...target,
      intel: {
        recorded_at: 10 * DAY - gameHoursMs(1),
        troops: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 2,
          },
        ],
        defenses: null,
        resources: {
          plastic: 20_000,
          mushroom: 5_000,
          plasma: 0,
          water: 0,
        },
        shelter_hidden: null,
      },
    }
    assert.strictEqual(needsSpyReport(spied, 10 * DAY), false)

    const win = scoreRaid({
      target: spied,
      army: [
        {
          code: TroopCode.WAR_MACHINE,
          count: 30,
        },
      ],
      human_target_score_bonus: 500,
      strike_back: false,
    })
    assert.ok(win)
    assert.strictEqual(win.loot.plastic, 20_000)
    assert.strictEqual(scoreRaid({
      target: {
        ...spied,
        intel: {
          ...spied.intel,
          troops: [
            {
              code: TroopCode.WAR_MACHINE,
              count: 500,
            },
          ],
        },
      },
      army: [
        {
          code: TroopCode.PRIME_UNIT,
          count: 5,
        },
      ],
      human_target_score_bonus: 0,
      strike_back: false,
    }), null)
    assert.strictEqual(carriersForLoot({
      loot: win.loot,
      carrier: TroopCode.HAULER,
      available: 10,
    }), 3)
  })
})

describe('pacing on the top human (slice 058 §7)', () => {
  const alpha = getSystemAiProfile(SystemAiProfileId.SINGULARITY_DEFAULT)
  const harrow = getSystemAiProfile(SystemAiProfileId.ASH_LITURGY_AGGRESSIVE)
  const reference = {
    player_id: 'h',
    name: 'H',
    score: 500,
    cities: 3,
    building_levels: 200,
    army_power: 100,
  }

  it('derives the targets from the top human, by personality', () => {
    const early = pacingTargets({
      reference,
      profile: alpha,
      ai_cities: 2,
      outpost_limit: 15,
      city_limit: 5,
      ai_age_ms: DAY,
      now: 0,
    })
    assert.deepStrictEqual([
      early.cities,
      early.outposts,
      early.building_levels,
      early.army_power,
    ], [
      3,
      11,
      180,
      80,
    ])
    const late = pacingTargets({
      reference,
      profile: harrow,
      ai_cities: 2,
      outpost_limit: 15,
      city_limit: 5,
      ai_age_ms: 5 * DAY,
      now: 0,
    })
    assert.deepStrictEqual([
      late.cities,
      late.building_levels,
      late.army_power,
    ], [
      2,
      140,
      120,
    ])
  })

  it('falls back to a fixed early reference without humans: 2 cities and 40 combat units by day 7', () => {
    const start = pacingTargets({
      reference: null,
      profile: harrow,
      ai_cities: 1,
      outpost_limit: 15,
      city_limit: 5,
      ai_age_ms: 0,
      now: 0,
    })
    const day_7 = pacingTargets({
      reference: null,
      profile: harrow,
      ai_cities: 1,
      outpost_limit: 15,
      city_limit: 5,
      ai_age_ms: 7 * DAY,
      now: 0,
    })
    assert.deepStrictEqual([
      start.cities,
      start.army_power,
    ], [
      1,
      0,
    ])
    assert.deepStrictEqual([
      day_7.cities,
      day_7.army_power,
    ], [
      2,
      40,
    ])
    assert.strictEqual(outpostTarget({
      cities: 5,
      outpost_limit: 20,
    }), 20)
  })

  it('counts combat units only in the army power', () => {
    assert.strictEqual(armyPower([
      {
        code: TroopCode.HAULER,
        count: 10,
      },
    ]), 0)
    assert.strictEqual(armyPower([
      {
        code: TroopCode.LEGIONNAIRE,
        count: 10,
      },
    ]), 10)
  })
})
