import assert from 'node:assert/strict'
import { Factory } from '#app/factory'
import { upgradeBuilding } from '#app/command/building/upgrade'
import { citySettle } from '#app/command/city/settle'
import { buildDefense } from '#app/command/defense/build'
import { cancelExchangeOrder } from '#app/command/exchange/cancel'
import { placeExchangeOrder } from '#app/command/exchange/place'
import {
  haulTribute,
  launchRevolt,
  setOccupationPolicy,
  withdrawOccupation,
} from '#app/command/occupation/actions'
import { abandonOutpost } from '#app/command/outpost/abandon'
import { outpostSetPermanent } from '#app/command/outpost/set-permanent'
import { executeSystemStep } from '#app/command/player/system/execute'
import { researchTechnology } from '#app/command/technology/research'
import { redirectTroopMovement } from '#app/command/troop/movement/control'
import { createTroopMovement } from '#app/command/troop/movement/create'
import { returnFromPost } from '#app/command/troop/post/actions'
import { recruitTroop } from '#app/command/troop/recruit'
import { disbandTroops } from '#app/command/troop/disband'
import { BuildingCode } from '#core/building/constant/code'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { DefenseCode } from '#core/defense/constant/code'
import { ExchangeResource } from '#core/exchange/value/resource'
import { ExchangeSide } from '#core/exchange/value/side'
import { HARROW_SYSTEM_PLAYER_NAME } from '#core/player/constant/system'
import type { AiStep } from '#core/player/system/goal/type'
import { TechnologyCode } from '#core/technology/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopCode } from '#core/troop/constant/code'

vi.mock('#app/command/building/upgrade', () => ({ upgradeBuilding: vi.fn(async () => undefined) }))
vi.mock('#app/command/city/settle', () => ({ citySettle: vi.fn(async () => ({ city_id: 'new-city' })) }))
vi.mock('#app/command/defense/build', () => ({ buildDefense: vi.fn(async () => undefined) }))
vi.mock('#app/command/exchange/cancel', () => ({ cancelExchangeOrder: vi.fn(async () => undefined) }))
vi.mock('#app/command/exchange/place', () => ({ placeExchangeOrder: vi.fn(async () => ({ order_id: 'order-1' })) }))
vi.mock('#app/command/outpost/abandon', () => ({ abandonOutpost: vi.fn(async () => ({ outpost_id: 'outpost-1' })) }))
vi.mock('#app/command/outpost/set-permanent', () => ({ outpostSetPermanent: vi.fn(async () => undefined) }))
vi.mock('#app/command/technology/research', () => ({ researchTechnology: vi.fn(async () => undefined) }))
vi.mock('#app/command/troop/recruit', () => ({ recruitTroop: vi.fn(async () => undefined) }))
vi.mock('#app/command/troop/disband', () => ({ disbandTroops: vi.fn(async ({ count }: { count: number }) => ({ disbanded: count })) }))
vi.mock('#app/command/troop/movement/create', () => ({
  createTroopMovement: vi.fn(async () => ({
    movement_id: 'movement-1',
    meeting: null,
  })),
}))
vi.mock('#app/command/troop/movement/control', () => ({
  redirectTroopMovement: vi.fn(async () => ({
    movement_id: 'movement-2',
    arrive_at: 42,
  })),
}))
vi.mock('#app/command/troop/post/actions', () => ({ returnFromPost: vi.fn(async () => ({ movement_id: 'movement-3' })) }))
vi.mock('#app/command/occupation/actions', () => ({
  setOccupationPolicy: vi.fn(async () => undefined),
  haulTribute: vi.fn(async () => ({ movement_id: 'haul-1' })),
  withdrawOccupation: vi.fn(async () => undefined),
  launchRevolt: vi.fn(async () => ({
    outcome: 'win',
    report_id: 'report-1',
  })),
}))

const BOT = 'bot'
const ORIGIN = {
  x: 3,
  y: 3,
}
const TARGET = {
  x: 9,
  y: 4,
}
const TROOPS = [ {
  code: TroopCode.LEGIONNAIRE,
  count: 12,
} ]

const run = (step: AiStep) => executeSystemStep({
  player_id: BOT,
  step,
})

describe('system player step executors (slices 058, 068, 070)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('runs city steps through the human commands and logs what they did', async () => {
    assert.deepEqual(await run({
      kind: 'upgrade',
      city_id: 'c1',
      building: BuildingCode.RECYCLING_PLANT,
      level: 4,
    }), {
      city_id: 'c1',
      building_code: BuildingCode.RECYCLING_PLANT,
      building_level: 4,
    })
    assert.deepEqual(vi.mocked(upgradeBuilding).mock.calls[0][0], {
      player_id: BOT,
      city_id: 'c1',
      building_code: BuildingCode.RECYCLING_PLANT,
    })

    assert.deepEqual(await run({
      kind: 'research',
      city_id: 'c1',
      technology: TechnologyCode.ARCHITECTURE,
      level: 2,
    }), {
      city_id: 'c1',
      technology_code: TechnologyCode.ARCHITECTURE,
      technology_level: 2,
    })
    assert.equal(vi.mocked(researchTechnology).mock.calls[0][0].technology_code, TechnologyCode.ARCHITECTURE)

    await run({
      kind: 'recruit',
      city_id: 'c1',
      troop: TroopCode.LEGIONNAIRE,
      count: 7,
    })
    assert.deepEqual(vi.mocked(recruitTroop).mock.calls[0][0], {
      player_id: BOT,
      city_id: 'c1',
      troop_code: TroopCode.LEGIONNAIRE,
      count: 7,
    })

    await run({
      kind: 'defense',
      city_id: 'c1',
      defense: DefenseCode.TURRET,
      count: 3,
    })
    assert.deepEqual(vi.mocked(buildDefense).mock.calls[0][0], {
      player_id: BOT,
      city_id: 'c1',
      defense_code: DefenseCode.TURRET,
      count: 3,
    })

    assert.deepEqual(await run({
      kind: 'order',
      city_id: 'c1',
      side: ExchangeSide.SELL,
      resource: ExchangeResource.PLASMA,
      lots: 2,
      price: 90,
    }), {
      order_id: 'order-1',
      city_id: 'c1',
      side: ExchangeSide.SELL,
      resource: ExchangeResource.PLASMA,
      lots: 2,
      price: 90,
    })
    assert.equal(vi.mocked(placeExchangeOrder).mock.calls[0][0].player_id, BOT)

    assert.deepEqual(await run({
      kind: 'cancel_order',
      order_id: 'order-9',
    }), { order_id: 'order-9' })
    assert.deepEqual(vi.mocked(cancelExchangeOrder).mock.calls[0][0], {
      player_id: BOT,
      order_id: 'order-9',
    })
  })

  it('makes outposts permanent, abandons them with a reason and settles them under the empire prefix', async () => {
    await run({
      kind: 'make_permanent',
      outpost_id: 'o1',
    })
    assert.deepEqual(vi.mocked(outpostSetPermanent).mock.calls[0][0], {
      player_id: BOT,
      outpost_id: 'o1',
    })

    assert.deepEqual(await run({
      kind: 'abandon',
      outpost_id: 'o1',
      reason: 'unprofitable',
      at: ORIGIN,
    }), {
      outpost_id: 'outpost-1',
      reason: 'unprofitable',
    })
    assert.deepEqual(vi.mocked(abandonOutpost).mock.calls[0][0], {
      player_id: BOT,
      outpost_id: 'o1',
    })

    const players: Record<string, string> = {
      bot: HARROW_SYSTEM_PLAYER_NAME,
      other: 'Unknown empire',
    }
    const cities: Record<string, { name: string }[]> = {
      bot: [
        { name: 'Cinder I' },
        { name: 'Cinder III' },
      ],
      other: [],
    }
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      city: { list: async ({ player_id }: { player_id: string }) => cities[player_id] },
      player: { get: async (player_id: string) => ({ name: players[player_id] }) },
    } as never)

    assert.deepEqual(await run({
      kind: 'settle',
      outpost_id: 'o2',
    }), {
      outpost_id: 'o2',
      city_id: 'new-city',
      city_name: 'Cinder II',
    })
    assert.deepEqual(vi.mocked(citySettle).mock.calls[0][0], {
      player_id: BOT,
      outpost_id: 'o2',
      city_name: 'Cinder II',
    })

    const other = await executeSystemStep({
      player_id: 'other',
      step: {
        kind: 'settle',
        outpost_id: 'o3',
      },
    })
    assert.equal(other.city_name, 'Core I')
  })

  it('sends plain movements with their action, cargo, strategy and attack mode', async () => {
    const resources = {
      plastic: 100,
      mushroom: 0,
      plasma: 0,
      water: 0,
    }
    for (const [
      step,
      action,
    ] of [
        [
          {
            kind: 'explore',
            origin: ORIGIN,
            destination: TARGET,
            troops: TROOPS,
          },
          MovementAction.EXPLORE,
        ],
        [
          {
            kind: 'spy',
            origin: ORIGIN,
            destination: TARGET,
            troops: TROOPS,
          },
          MovementAction.SPY,
        ],
        [
          {
            kind: 'collect',
            origin: ORIGIN,
            destination: TARGET,
            troops: TROOPS,
          },
          MovementAction.COLLECT,
        ],
        [
          {
            kind: 'caravan',
            origin: ORIGIN,
            destination: TARGET,
            troops: TROOPS,
            resources,
          },
          MovementAction.CARAVAN,
        ],
      ] as [AiStep, MovementAction][]) {
      const payload = await run(step)
      assert.equal(payload.action, action)
      assert.equal(payload.movement_id, 'movement-1')
    }
    const calls = vi.mocked(createTroopMovement).mock.calls.map(([ args ]) => args)
    assert.deepEqual(calls.map(args => args.action), [
      MovementAction.EXPLORE,
      MovementAction.SPY,
      MovementAction.COLLECT,
      MovementAction.CARAVAN,
    ])
    assert.equal('resources' in calls[0], false)
    assert.deepEqual(calls[3].resources, resources)
    assert.ok(calls.every(args => args.combat_strategy === undefined))

    vi.mocked(createTroopMovement).mockClear()
    const transport = await run({
      kind: 'transport',
      origin: ORIGIN,
      destination: TARGET,
      troops: TROOPS,
      resources,
    })
    assert.deepEqual(transport.resources, resources)

    const base = await run({
      kind: 'base',
      purpose: 'staff',
      origin: ORIGIN,
      destination: TARGET,
      troops: TROOPS,
    })
    assert.equal(base.purpose, 'staff')
    assert.equal(base.action, MovementAction.BASE)

    await run({
      kind: 'attack',
      origin: ORIGIN,
      destination: TARGET,
      troops: TROOPS,
      strategy: CombatStrategy.OPENING_STRIKE,
      target_player_id: 'target',
      attack_mode: 'occupy',
    })
    await run({
      kind: 'attack',
      origin: ORIGIN,
      destination: TARGET,
      troops: TROOPS,
      strategy: CombatStrategy.HOLD_THE_LINE,
      target_player_id: 'target',
    })
    const [
      , , occupy,
      raid,
    ] = vi.mocked(createTroopMovement).mock.calls.map(([ args ]) => args)
    assert.equal(occupy.action, MovementAction.ATTACK)
    assert.equal(occupy.combat_strategy, CombatStrategy.OPENING_STRIKE)
    assert.equal(occupy.attack_mode, 'occupy')
    assert.equal(raid.combat_strategy, CombatStrategy.HOLD_THE_LINE)
    assert.equal('attack_mode' in raid, false)
  })

  it('intercepts, ambushes, redirects and recalls posts like a player', async () => {
    vi.mocked(createTroopMovement).mockResolvedValueOnce({
      movement_id: 'interceptor',
      meeting: { coordinates: TARGET },
    } as never)
    assert.deepEqual(await run({
      kind: 'intercept',
      origin: ORIGIN,
      target_movement_id: 'attack-1',
      troops: TROOPS,
      strategy: CombatStrategy.OPENING_STRIKE,
    }), {
      movement_id: 'interceptor',
      action: MovementAction.INTERCEPT,
      origin: ORIGIN,
      destination: TARGET,
      target_movement_id: 'attack-1',
      move_troops: TROOPS,
    })
    assert.deepEqual(vi.mocked(createTroopMovement).mock.calls[0][0], {
      player_id: BOT,
      action: MovementAction.INTERCEPT,
      origin: ORIGIN,
      target_movement_id: 'attack-1',
      move_troops: TROOPS,
      combat_strategy: CombatStrategy.OPENING_STRIKE,
    })
    // No meeting cell known: the payload says so.
    const blind = await run({
      kind: 'intercept',
      origin: ORIGIN,
      target_movement_id: 'attack-2',
      troops: TROOPS,
      strategy: CombatStrategy.OPENING_STRIKE,
    })
    assert.equal(blind.destination, null)

    const ambush = await run({
      kind: 'ambush',
      origin: ORIGIN,
      destination: TARGET,
      troops: TROOPS,
      strategy: CombatStrategy.HOLD_THE_LINE,
    })
    assert.equal(ambush.action, MovementAction.AMBUSH)
    assert.equal(vi.mocked(createTroopMovement).mock.calls[2][0].combat_strategy, CombatStrategy.HOLD_THE_LINE)

    assert.deepEqual(await run({
      kind: 'redirect',
      movement_id: 'attack-9',
      destination: ORIGIN,
      action: 'base',
    }), {
      movement_id: 'movement-2',
      destination: ORIGIN,
      arrive_at: 42,
    })
    assert.deepEqual(vi.mocked(redirectTroopMovement).mock.calls[0][0], {
      player_id: BOT,
      movement_id: 'attack-9',
      destination: ORIGIN,
      action: MovementAction.BASE,
    })

    assert.deepEqual(await run({
      kind: 'post_return',
      post_id: 'post-1',
    }), {
      post_id: 'post-1',
      movement_id: 'movement-3',
    })
    assert.deepEqual(vi.mocked(returnFromPost).mock.calls[0][0], {
      player_id: BOT,
      post_id: 'post-1',
    })
  })

  it('sets the tribute policy, hauls, withdraws and revolts through the occupation commands', async () => {
    await run({
      kind: 'occupation_policy',
      occupation_id: 'occ-1',
      policy: 'heavy',
    })
    assert.deepEqual(vi.mocked(setOccupationPolicy).mock.calls[0][0], {
      player_id: BOT,
      occupation_id: 'occ-1',
      policy: 'heavy',
    })

    assert.deepEqual(await run({
      kind: 'occupation_haul',
      occupation_id: 'occ-1',
      troops: TROOPS,
      destination: ORIGIN,
    }), {
      occupation_id: 'occ-1',
      movement_id: 'haul-1',
    })
    assert.deepEqual(vi.mocked(haulTribute).mock.calls[0][0], {
      player_id: BOT,
      occupation_id: 'occ-1',
      troops: TROOPS,
      destination: ORIGIN,
    })

    assert.deepEqual(await run({
      kind: 'occupation_withdraw',
      occupation_id: 'occ-1',
    }), { occupation_id: 'occ-1' })
    assert.equal(vi.mocked(withdrawOccupation).mock.calls.length, 1)

    assert.deepEqual(await run({
      kind: 'revolt',
      occupation_id: 'occ-2',
      strategy: CombatStrategy.HOLD_THE_LINE,
    }), {
      occupation_id: 'occ-2',
      outcome: 'win',
      report_id: 'report-1',
    })
    assert.deepEqual(vi.mocked(launchRevolt).mock.calls[0][0], {
      player_id: BOT,
      occupation_id: 'occ-2',
      combat_strategy: CombatStrategy.HOLD_THE_LINE,
    })
  })

  it('disbands city combat units in a Shortage (slice 077 §6)', async () => {
    assert.deepEqual(await run({
      kind: 'disband',
      city_id: 'c1',
      troop: TroopCode.LEGIONNAIRE,
      count: 12,
    }), {
      city_id: 'c1',
      troop_code: TroopCode.LEGIONNAIRE,
      count: 12,
    })
    assert.deepEqual(vi.mocked(disbandTroops).mock.calls[0][0], {
      player_id: BOT,
      location: {
        kind: 'city',
        id: 'c1',
      },
      code: TroopCode.LEGIONNAIRE,
      count: 12,
    })
  })

  it('throws the command error back to the tick', async () => {
    vi.mocked(upgradeBuilding).mockRejectedValueOnce(new Error('building:not-enough-resources'))
    await assert.rejects(run({
      kind: 'upgrade',
      city_id: 'c1',
      building: BuildingCode.RECYCLING_PLANT,
      level: 2,
    }), (err: Error) => err.message === 'building:not-enough-resources')
  })
})
