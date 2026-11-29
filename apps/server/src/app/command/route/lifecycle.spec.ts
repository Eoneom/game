import assert from 'assert'
import { Factory } from '#adapter/factory'
import { setRouteRefusals } from '#app/command/alliance/route-refusals'
import { checkResourceRoute } from '#app/command/route/check'
import { createResourceRoute } from '#app/command/route/create'
import {
  deleteResourceRoute,
  pauseResourceRoute,
  resumeResourceRoute,
} from '#app/command/route/state'
import { updateResourceRoute } from '#app/command/route/update'
import { finishTroopBaseMovement } from '#app/command/troop/movement/finish/base'
import { finishTroopTransportMovement } from '#app/command/troop/movement/finish/transport'
import { createTroopMovement } from '#app/command/troop/movement/create'
import { listResourceRoutes } from '#app/query/route/list'
import {
  ROUTE_WORLD_CITY_CAPACITY,
  RouteWorld,
} from '#app/test-support/route-world'
import { spyObjectiveRecorder } from '#app/test-support/objective-recorder'
import { CityEntity } from '#core/city/entity'
import { ReportType } from '#core/communication/value/report-type'
import { AppEvent } from '#core/events'
import { FactionCode } from '#core/faction/constant/code'
import { RouteError } from '#core/route/error'
import type {
  ResourceRoute,
  RouteRule,
} from '#core/route/type'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopEntity } from '#core/troop/entity'
import { TroopError } from '#core/troop/error'
import type { MovementEntity } from '#core/troop/movement/entity'
import type { RouteDefinitionInput } from '#app/command/route/shared'
import { now } from '#shared/time'

const T = TroopCode.LIGHT_TRANSPORTER
const HOUR = 3_600_000
const every = (every_ms: number): RouteRule => ({
  kind: 'interval',
  every_ms,
})

describe('resource routes (slice 061)', () => {
  let world: RouteWorld
  let me: string
  let ally: string
  let stranger: string
  let home: CityEntity
  let second: CityEntity
  let ally_city: CityEntity
  let stranger_city: CityEntity
  let outpost_id: string
  let outpost_cell: string

  beforeEach(() => {
    world = new RouteWorld()
    me = world.addPlayer({ name: 'Moi' })
    ally = world.addPlayer({ name: 'Allié' })
    stranger = world.addPlayer({ name: 'Inconnu' })
    world.ally('TAG', me, ally)
    home = world.addCity({
      player_id: me,
      x: 10,
      y: 10,
      name: 'Alpha',
    })
    second = world.addCity({
      player_id: me,
      x: 14,
      y: 10,
      name: 'Beta',
    })
    ally_city = world.addCity({
      player_id: ally,
      x: 20,
      y: 10,
      name: 'Gamma',
    })
    stranger_city = world.addCity({
      player_id: stranger,
      x: 30,
      y: 10,
      name: 'Delta',
    })
    const outpost = world.addOutpost({
      player_id: me,
      x: 12,
      y: 12,
    })
    outpost_id = outpost.id
    outpost_cell = outpost.cell_id
    world.addTroops({
      player_id: me,
      cell_id: home.cell_id,
      code: T,
      count: 5,
    })
    world.addTroops({
      player_id: me,
      cell_id: outpost_cell,
      code: T,
      count: 3,
    })
    world.bind()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const definition = (overrides: Partial<RouteDefinitionInput> = {}): RouteDefinitionInput => ({
    origin: {
      kind: 'city',
      id: home.id,
    },
    destination: {
      kind: 'city',
      id: second.id,
    },
    carriers: [
      {
        code: T,
        count: 2,
      },
    ],
    cargo: { plastic: { amount: 10_000 } },
    rule: every(HOUR),
    ...overrides,
  })

  const create = (overrides: Partial<RouteDefinitionInput> = {}): Promise<ResourceRoute> => createResourceRoute({
    player_id: me,
    input: definition(overrides),
  })

  const trip = (route_id: string): MovementEntity => {
    const [ movement ] = world.routeMovements(route_id)
    expect(movement).toBeDefined()
    return movement
  }

  /** The trip arrives, then its carriers come home. */
  const arriveAndReturn = async (route_id: string, at: number) => {
    const outbound = trip(route_id)
    const { base_movement } = await finishTroopTransportMovement({
      player_id: outbound.player_id,
      movement_id: outbound.id,
      arrived_at: at,
    })
    expect(base_movement?.route_id).toBe(route_id)
    if (base_movement) {
      await finishTroopBaseMovement({
        player_id: outbound.player_id,
        movement_id: base_movement.id,
        arrived_at: at + 1,
      })
    }
  }

  describe('definition', () => {
    it('allows outpost → own city, city → own city, city → own outpost and city → ally city', async () => {
      await expect(create({
        origin: {
          kind: 'outpost',
          id: outpost_id,
        },
        destination: {
          kind: 'city',
          id: home.id,
        },
        carriers: [
          {
            code: T,
            count: 1,
          },
        ],
      })).resolves.toMatchObject({ name: 'Avant-poste → Alpha' })
      await expect(create()).resolves.toMatchObject({ name: 'Alpha → Beta' })
      await expect(create({
        destination: {
          kind: 'outpost',
          id: outpost_id,
        },
        carriers: [
          {
            code: T,
            count: 1,
          },
        ],
      })).resolves.toMatchObject({ state: 'active' })
      await expect(create({
        name: 'Aide',
        destination: {
          kind: 'city',
          id: ally_city.id,
        },
        carriers: [
          {
            code: T,
            count: 1,
          },
        ],
      })).resolves.toMatchObject({ name: 'Aide' })
    })

    it('refuses a city that is not an ally, the origin itself, and a non-owned origin', async () => {
      await expect(create({
        destination: {
          kind: 'city',
          id: stranger_city.id,
        },
      })).rejects.toThrow(RouteError.NOT_ALLY)
      await expect(create({
        destination: {
          kind: 'city',
          id: home.id,
        },
      })).rejects.toThrow(RouteError.INVALID_DESTINATION)
      await expect(create({
        origin: {
          kind: 'city',
          id: ally_city.id,
        },
      })).rejects.toThrow(RouteError.INVALID_ORIGIN)
    })

    it('refuses water to an outpost and a trip heavier than the carriers', async () => {
      await expect(create({
        destination: {
          kind: 'outpost',
          id: outpost_id,
        },
        cargo: { water: { amount: 10 } },
      })).rejects.toThrow(RouteError.WATER_TO_OUTPOST)
      await expect(create({ cargo: { plastic: { amount: 20_001 } } })).rejects.toThrow(RouteError.CAPACITY_EXCEEDED)
    })

    it('needs the carriers at the origin, free of exchange orders and other routes', async () => {
      await expect(create({
        carriers: [
          {
            code: T,
            count: 6,
          },
        ],
      })).rejects.toThrow(RouteError.CARRIERS_UNAVAILABLE)
      world.exchange_reserved.push({
        cell_id: home.cell_id,
        player_id: me,
        troop_code: T,
        count: 2,
      })
      await create()
      await expect(create()).rejects.toThrow(RouteError.CARRIERS_UNAVAILABLE)
    })
  })

  describe('carriers', () => {
    it('are reserved from manual movements and freed on edit and on delete', async () => {
      const route = await create({
        carriers: [
          {
            code: T,
            count: 4,
          },
        ],
      })
      const send = (count: number) => createTroopMovement({
        player_id: me,
        origin: {
          x: 10,
          y: 10 
        },
        destination: {
          x: 14,
          y: 10 
        },
        action: MovementAction.TRANSPORT,
        move_troops: [
          {
            code: T,
            count,
          },
        ],
        resources: {
          plastic: 1,
          mushroom: 0,
          plasma: 0,
          water: 0,
        },
      })
      world.setStock(home.cell_id, { plastic: 100 })
      await expect(send(2)).rejects.toThrow(TroopError.NOT_ENOUGH_TROOPS)
      await expect(Factory.getResourceRoutePort().reservedCarriers({
        cell_id: home.cell_id,
        player_id: me,
      })).resolves.toEqual([
        {
          troop_code: T,
          count: 4,
        },
      ])

      await updateResourceRoute({
        player_id: me,
        route_id: route.id,
        input: definition({
          carriers: [
            {
              code: T,
              count: 3,
            },
          ],
        }),
      })
      await expect(send(2)).resolves.toMatchObject({ movement_id: expect.any(String) })
      await expect(send(1)).rejects.toThrow(TroopError.NOT_ENOUGH_TROOPS)

      await deleteResourceRoute({
        player_id: me,
        route_id: route.id,
      })
      await expect(send(3)).resolves.toMatchObject({ movement_id: expect.any(String) })
    })

    it('carriers lost defending leave the route; none left pauses it', async () => {
      const route = await create({
        carriers: [
          {
            code: T,
            count: 4,
          },
        ],
      })
      const stack = world.troops.find(troop => troop.cell_id === home.cell_id && troop.code === T)
      assert(stack)
      world.troops = world.troops.map(troop => troop.id === stack.id
        ? TroopEntity.create({
          ...troop,
          count: 3,
        })
        : troop)
      await Factory.getResourceRoutePort().onSettlementBattle({
        cell_id: home.cell_id,
        defender_player_id: me,
        captured: null,
        at: now(),
      })
      expect(world.routes.get(route.id)?.carriers).toEqual([
        {
          code: T,
          count: 3,
        },
      ])
      world.troops = world.troops.filter(troop => troop.id !== stack.id)
      await Factory.getResourceRoutePort().onSettlementBattle({
        cell_id: home.cell_id,
        defender_player_id: me,
        captured: null,
        at: now(),
      })
      expect(world.routes.get(route.id)).toMatchObject({
        state: 'paused',
        pause_reason: 'no_carriers',
        carriers: [],
      })
      await expect(resumeResourceRoute({
        player_id: me,
        route_id: route.id,
      })).rejects.toThrow(RouteError.CARRIERS_UNAVAILABLE)
    })
  })

  describe('departures', () => {
    it('sends a transport with every assigned carrier, min(amount, stock − reserve), flagged with the route', async () => {
      world.setStock(home.cell_id, {
        plastic: 7_000,
        mushroom: 300,
      })
      const route = await create({
        cargo: {
          plastic: {
            amount: 10_000,
            reserve: 1_000,
          },
          mushroom: { amount: 500 },
        },
      })
      const at = now()
      const result = await checkResourceRoute({
        route_id: route.id,
        at,
      })
      expect(result.kind).toBe('departed')
      const movement = trip(route.id)
      expect(movement.action).toBe(MovementAction.TRANSPORT)
      expect(movement.resources).toEqual({
        plastic: 6_000,
        mushroom: 300,
        plasma: 0,
        water: 0,
      })
      expect(world.troops.filter(troop => troop.movement_id === movement.id)).toEqual([
        expect.objectContaining({
          code: T,
          count: 2,
        }),
      ])
      expect(world.stockOf(home.cell_id)).toMatchObject({
        plastic: 1_000,
        mushroom: 0,
      })
      expect(world.routes.get(route.id)).toMatchObject({
        on_trip: true,
        last_departure_at: at,
      })
      // Its carriers are away: the route reserves nothing on the cell meanwhile.
      await expect(Factory.getResourceRoutePort().reservedCarriers({
        cell_id: home.cell_id,
        player_id: me,
      })).resolves.toEqual([])
    })

    it('skips while the carriers travel, counts the interval from the last departure', async () => {
      world.setStock(home.cell_id, { plastic: 50_000 })
      const route = await create({ rule: every(HOUR) })
      const start = now()
      expect((await checkResourceRoute({
        route_id: route.id,
        at: start,
      })).kind).toBe('departed')
      await expect(checkResourceRoute({
        route_id: route.id,
        at: start + HOUR,
      })).resolves.toEqual({
        kind: 'skipped',
        reason: 'carriers_away',
      })
      await checkResourceRoute({
        route_id: route.id,
        at: start + HOUR + 1,
      })
      expect(world.logs.filter(entry => entry.kind === 'skip')).toEqual([
        expect.objectContaining({
          detail: {
            reason: 'carriers_away',
            count: 2,
          } 
        }),
      ])

      await arriveAndReturn(route.id, start + 2 * HOUR)
      expect(world.routes.get(route.id)?.on_trip).toBe(false)
      expect(world.stationed(me, home.cell_id, T)).toBe(5)
      await expect(checkResourceRoute({
        route_id: route.id,
        at: start + HOUR - 1,
      })).resolves.toEqual({ kind: 'waiting' })
      expect((await checkResourceRoute({
        route_id: route.id,
        at: start + HOUR + 2,
      })).kind).toBe('departed')
    })

    it('skips without a movement slot, with nothing to carry, or when the reserve holds the stock', async () => {
      const route = await create({
        cargo: {
          plastic: {
            amount: 1_000,
            reserve: 500,
          } 
        } 
      })
      await expect(checkResourceRoute({
        route_id: route.id,
        at: now(),
      })).resolves.toEqual({
        kind: 'skipped',
        reason: 'nothing_to_carry',
      })
      world.setStock(home.cell_id, { plastic: 400 })
      await expect(checkResourceRoute({
        route_id: route.id,
        at: now(),
      })).resolves.toEqual({
        kind: 'skipped',
        reason: 'reserve_reached',
      })
      world.setStock(home.cell_id, { plastic: 4_000 })
      world.movement_limit = 0
      await expect(checkResourceRoute({
        route_id: route.id,
        at: now(),
      })).resolves.toEqual({
        kind: 'skipped',
        reason: 'no_slot',
      })
      expect(world.routes.get(route.id)?.state).toBe('active')
    })

    it('leaves on an origin fill threshold and waits for it again after a trip', async () => {
      const route = await create({
        rule: {
          kind: 'origin_fill',
          percent: 50,
        },
      })
      world.setStock(home.cell_id, { plastic: ROUTE_WORLD_CITY_CAPACITY * 0.4 })
      await expect(checkResourceRoute({
        route_id: route.id,
        at: now(),
      })).resolves.toEqual({ kind: 'waiting' })
      world.setStock(home.cell_id, { plastic: ROUTE_WORLD_CITY_CAPACITY * 0.6 })
      expect((await checkResourceRoute({
        route_id: route.id,
        at: now(),
      })).kind).toBe('departed')
      // While the carriers travel a threshold route records nothing.
      await expect(checkResourceRoute({
        route_id: route.id,
        at: now(),
      })).resolves.toEqual({ kind: 'waiting' })
      await arriveAndReturn(route.id, now())
      // 60 % − 10 000 = 50 %: still at the threshold, so it leaves again.
      expect((await checkResourceRoute({
        route_id: route.id,
        at: now(),
      })).kind).toBe('departed')
      await arriveAndReturn(route.id, now())
      await expect(checkResourceRoute({
        route_id: route.id,
        at: now(),
      })).resolves.toEqual({ kind: 'waiting' })
    })

    it('leaves when the destination stock of a resource is below N', async () => {
      world.setStock(home.cell_id, { mushroom: 30_000 })
      const route = await create({
        cargo: { mushroom: { amount: 5_000 } },
        rule: {
          kind: 'destination_below',
          resource: 'mushroom',
          amount: 4_000,
        },
      })
      world.setStock(second.cell_id, { mushroom: 4_000 })
      await expect(checkResourceRoute({
        route_id: route.id,
        at: now(),
      })).resolves.toEqual({ kind: 'waiting' })
      world.setStock(second.cell_id, { mushroom: 3_999 })
      expect((await checkResourceRoute({
        route_id: route.id,
        at: now(),
      })).kind).toBe('departed')
      await arriveAndReturn(route.id, now())
      expect(world.stockOf(second.cell_id).mushroom).toBe(8_999)
      await expect(checkResourceRoute({
        route_id: route.id,
        at: now(),
      })).resolves.toEqual({ kind: 'waiting' })
    })
  })

  describe('delivery', () => {
    it('unloads like a transport: capacity, overflow rides home, no transport report, history and counters', async () => {
      const recorder = spyObjectiveRecorder()
      world.setStock(home.cell_id, { plastic: 20_000 })
      world.setStock(second.cell_id, { plastic: ROUTE_WORLD_CITY_CAPACITY - 3_000 })
      const route = await create({ cargo: { plastic: { amount: 8_000 } } })
      await checkResourceRoute({
        route_id: route.id,
        at: now(),
      })
      const outbound = trip(route.id)
      const { base_movement } = await finishTroopTransportMovement({
        player_id: me,
        movement_id: outbound.id,
        arrived_at: now(),
      })
      expect(world.stockOf(second.cell_id).plastic).toBe(ROUTE_WORLD_CITY_CAPACITY)
      expect(base_movement?.resources.plastic).toBe(5_000)
      expect(base_movement?.is_return).toBe(true)
      expect(world.reports).toEqual([])
      expect(world.logs.find(entry => entry.kind === 'trip')?.detail).toMatchObject({
        movement_id: outbound.id,
        sent: { plastic: 8_000 },
        delivered: { plastic: 3_000 },
        outcome: 'delivered',
      })
      expect(recorder.count).toHaveBeenCalledWith({
        player_id: me,
        counter: 'transports_delivered',
      })
      expect(recorder.count).toHaveBeenCalledWith({
        player_id: me,
        counter: 'resources_transported',
        delta: 3_000,
      })
      assert(base_movement)
      await finishTroopBaseMovement({
        player_id: me,
        movement_id: base_movement.id,
        arrived_at: now(),
      })
      // The overflow is back home, without a return report.
      expect(world.stockOf(home.cell_id).plastic).toBe(17_000)
      expect(world.reports).toEqual([])
      expect(world.routes.get(route.id)?.on_trip).toBe(false)
    })

    it('credits an ally, who gets a delivery report and route:delivered', async () => {
      world.setStock(home.cell_id, { plastic: 20_000 })
      const route = await create({
        destination: {
          kind: 'city',
          id: ally_city.id,
        },
      })
      await checkResourceRoute({
        route_id: route.id,
        at: now(),
      })
      await finishTroopTransportMovement({
        player_id: me,
        movement_id: trip(route.id).id,
        arrived_at: now(),
      })
      expect(world.stockOf(ally_city.cell_id).plastic).toBe(10_000)
      expect(world.reports).toEqual([
        expect.objectContaining({
          type: ReportType.DELIVERY,
          player_id: ally,
          resources: expect.objectContaining({ plastic: 10_000 }),
        }),
      ])
      expect(world.deliveries.get(world.reports[0].id)).toEqual({
        sender_player_id: me,
        route_name: 'Alpha → Gamma',
      })
      expect(world.events).toContainEqual({
        event: AppEvent.RouteDelivered,
        payload: expect.objectContaining({
          player_id: ally,
          sender_name: 'Moi',
          sender_tag: 'TAG',
        }),
      })
    })

    it('an ally refusing the sender pauses the route; a trip under way rides home with its cargo', async () => {
      world.setStock(home.cell_id, { plastic: 20_000 })
      const route = await create({
        destination: {
          kind: 'city',
          id: ally_city.id,
        },
      })
      await checkResourceRoute({
        route_id: route.id,
        at: now(),
      })
      await setRouteRefusals({
        player_id: ally,
        refused_player_ids: [ me ],
      })
      expect(world.routes.get(route.id)).toMatchObject({
        state: 'paused',
        pause_reason: 'refused',
      })
      const { base_movement } = await finishTroopTransportMovement({
        player_id: me,
        movement_id: trip(route.id).id,
        arrived_at: now(),
      })
      expect(world.stockOf(ally_city.cell_id).plastic).toBe(0)
      expect(base_movement?.resources.plastic).toBe(10_000)
      await expect(resumeResourceRoute({
        player_id: me,
        route_id: route.id,
      })).rejects.toThrow(RouteError.REFUSED)
      await expect(create({
        destination: {
          kind: 'city',
          id: ally_city.id,
        },
      })).rejects.toThrow(RouteError.REFUSED)
    })
  })

  describe('failures', () => {
    it('a trip that vanished on the way pauses the route (« Convoi perdu »)', async () => {
      world.setStock(home.cell_id, { plastic: 20_000 })
      const route = await create()
      await checkResourceRoute({
        route_id: route.id,
        at: now(),
      })
      world.movements.clear()
      await expect(checkResourceRoute({
        route_id: route.id,
        at: now(),
      })).resolves.toEqual({
        kind: 'paused',
        reason: 'convoy_lost',
      })
      expect(world.routes.get(route.id)).toMatchObject({
        carriers: [],
        on_trip: false,
      })
      expect(world.events).toContainEqual({
        event: AppEvent.RouteUpdated,
        payload: expect.objectContaining({
          route_id: route.id,
          event: 'paused',
          pause_reason: 'convoy_lost',
        }),
      })
    })

    it('a captured destination pauses, a captured origin deletes the route', async () => {
      const to_second = await create()
      const from_outpost = await create({
        origin: {
          kind: 'outpost',
          id: outpost_id,
        },
        destination: {
          kind: 'city',
          id: second.id,
        },
        carriers: [
          {
            code: T,
            count: 1,
          },
        ],
      })
      await Factory.getResourceRoutePort().onSettlementBattle({
        cell_id: second.cell_id,
        defender_player_id: me,
        captured: {
          kind: 'city',
          id: second.id,
        },
        at: now(),
      })
      expect(world.routes.get(to_second.id)).toMatchObject({
        state: 'paused',
        pause_reason: 'destination_lost',
      })
      await Factory.getResourceRoutePort().onSettlementBattle({
        cell_id: outpost_cell,
        defender_player_id: me,
        captured: {
          kind: 'outpost',
          id: outpost_id,
        },
        at: now(),
      })
      expect(world.routes.has(from_outpost.id)).toBe(false)
    })

    it('notices lost endpoints at the check too', async () => {
      const enemy = world.addPlayer({
        name: 'Ennemi',
        faction_code: FactionCode.THE_ASH_LITURGY,
      })
      const route = await create()
      world.cities.set(second.id, CityEntity.create({
        ...second,
        player_id: enemy,
      }))
      await expect(checkResourceRoute({
        route_id: route.id,
        at: now(),
      })).resolves.toEqual({
        kind: 'paused',
        reason: 'destination_lost',
      })
      const from_outpost = await create({
        origin: {
          kind: 'outpost',
          id: outpost_id,
        },
        destination: {
          kind: 'city',
          id: home.id,
        },
        carriers: [
          {
            code: T,
            count: 1,
          },
        ],
      })
      world.outposts.delete(outpost_id)
      await expect(checkResourceRoute({
        route_id: from_outpost.id,
        at: now(),
      })).resolves.toEqual({ kind: 'deleted' })
    })

    it('leaving the alliance pauses routes to former allies (« Plus allié »); resume checks again', async () => {
      const route = await create({
        destination: {
          kind: 'city',
          id: ally_city.id,
        },
      })
      world.alliance_of.delete(ally)
      await Factory.getResourceRoutePort().onAllianceSplit({
        departed_ids: [ ally ],
        remaining_ids: [ me ],
        at: now(),
      })
      expect(world.routes.get(route.id)).toMatchObject({
        state: 'paused',
        pause_reason: 'not_ally',
      })
      await expect(resumeResourceRoute({
        player_id: me,
        route_id: route.id,
      })).rejects.toThrow(RouteError.NOT_ALLY)
    })

    it('pause and resume by the player', async () => {
      const route = await create()
      await pauseResourceRoute({
        player_id: me,
        route_id: route.id,
      })
      await expect(checkResourceRoute({
        route_id: route.id,
        at: now(),
      })).resolves.toEqual({ kind: 'waiting' })
      await expect(resumeResourceRoute({
        player_id: me,
        route_id: route.id,
      })).resolves.toMatchObject({
        state: 'active',
        pause_reason: null,
      })
      await expect(pauseResourceRoute({
        player_id: ally,
        route_id: route.id,
      })).rejects.toThrow(RouteError.NOT_FOUND)
    })
  })

  it('lists routes with endpoints, capacity, next departure and history', async () => {
    world.setStock(home.cell_id, { plastic: 20_000 })
    const route = await create({
      destination: {
        kind: 'city',
        id: ally_city.id,
      },
    })
    await checkResourceRoute({
      route_id: route.id,
      at: now(),
    })
    const [ item ] = await listResourceRoutes({ player_id: me })
    expect(item).toMatchObject({
      id: route.id,
      origin: {
        label: 'Alpha',
        coordinates: {
          x: 10,
          y: 10,
        },
        owner: null,
      },
      destination: {
        label: 'Gamma',
        owner: {
          player_id: ally,
          name: 'Allié',
          tag: 'TAG',
        },
      },
      capacity: 20_000,
      on_trip: true,
      history: [
        expect.objectContaining({
          kind: 'trip',
          delivered: null,
        }),
      ],
    })
    expect(item.next_departure_at).toBe((item.last_departure_at ?? 0) + HOUR)
  })
})
