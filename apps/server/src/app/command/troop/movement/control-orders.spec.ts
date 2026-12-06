import {
  haltTroopMovement,
  movementControls,
  redirectTroopMovement,
} from '#app/command/troop/movement/control'
import { Factory } from '#app/factory'
import { NeutralFogPort } from '#app/test-support/neutral/fog'
import {
  FieldWorld,
  straightPath,
} from '#app/test-support/field-world'
import { CombatError } from '#core/combat/error'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { AppEvent } from '#core/events'
import { FactionCode } from '#core/faction/constant/code'
import { DETECTION_LEVEL_ALERT } from '#core/intel/service'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopError } from '#core/troop/error'
import { MovementEntity } from '#core/troop/movement/entity'

const T0 = 1_000_000
const HOME = {
  x: 2,
  y: 10,
}
const FAR = {
  x: 12,
  y: 10,
}
const ENEMY_CITY = {
  x: 12,
  y: 14,
}

/** More « Halte » and « Modifier » cases (slice 068 §3, §5): explorations, attacks, routes and refusals. */
describe('movement control orders (slice 068)', () => {
  let world: FieldWorld
  let fog: NeutralFogPort

  const at = (time: number) => {
    vi.setSystemTime(time)
  }

  const attack = (destination = FAR) => world.addMovement({
    id: 'raid',
    player_id: 'me',
    action: MovementAction.ATTACK,
    cells: straightPath(HOME, destination),
    started_at: T0,
    arrive_at: T0 + 20_000,
    troops: [
      {
        code: TroopCode.LEGIONNAIRE,
        count: 5,
      },
    ],
    combat_strategy: CombatStrategy.BALANCED,
  })

  beforeEach(() => {
    vi.useFakeTimers({ toFake: [ 'Date' ] })
    world = new FieldWorld().install()
    fog = new NeutralFogPort()
    Factory.setFogPort(fog)
    world.addPlayer('me')
    world.addPlayer('enemy', { faction_code: FactionCode.THE_ASH_LITURGY })
    world.addCity('home', 'me', HOME)
    world.addCity('enemy-city', 'enemy', ENEMY_CITY)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('lets the owner halt and redirect a plain movement', async () => {
    const movement = attack()
    expect(await movementControls(movement, 'me')).toEqual({
      can_halt: true,
      can_redirect: true,
      reason: null,
    })
    expect(await movementControls(movement, 'enemy')).toMatchObject({ reason: 'not_owner' })
  })

  it('refuses a guild delivery and a movement that already arrived', async () => {
    const movement = attack()
    vi.spyOn(Factory.getGuildPort(), 'isDelivery').mockResolvedValue(true)
    expect(await movementControls(movement, 'me')).toMatchObject({ reason: 'guild_delivery' })
    at(T0 + 1_000)
    await expect(haltTroopMovement({
      player_id: 'me',
      movement_id: 'raid',
    })).rejects.toMatchObject({ detail: 'guild_delivery' })

    vi.restoreAllMocks()
    world.install()
    at(T0 + 30_000)
    await expect(haltTroopMovement({
      player_id: 'me',
      movement_id: 'raid',
    })).rejects.toThrow(TroopError.MOVEMENT_NOT_FOUND)
  })

  it('maps the crossed cells and the scout disc of a halted exploration', async () => {
    const reveal = vi.spyOn(fog, 'reveal').mockResolvedValue(undefined as never)
    world.addMovement({
      id: 'scouting',
      player_id: 'me',
      action: MovementAction.EXPLORE,
      cells: straightPath(HOME, FAR),
      started_at: T0,
      arrive_at: T0 + 10_000,
      troops: [
        {
          code: TroopCode.EXPLORER,
          count: 1,
        },
      ],
    })
    at(T0 + 3_500)

    const result = await haltTroopMovement({
      player_id: 'me',
      movement_id: 'scouting',
    })

    expect(world.posts.get(result.post_id as string)?.kind).toBe('reconnaissance')
    expect(reveal).toHaveBeenCalledWith(expect.objectContaining({
      player_id: 'me',
      source: 'explore',
      cells: expect.arrayContaining([
        HOME,
        {
          x: 5,
          y: 10,
        },
      ]),
    }))
  })

  it('tells a defender with Détection that a halted attack no longer comes', async () => {
    world.detection.set('enemy', DETECTION_LEVEL_ALERT)
    attack(ENEMY_CITY)
    at(T0 + 3_500)

    await haltTroopMovement({
      player_id: 'me',
      movement_id: 'raid',
    })

    expect(world.eventsNamed(AppEvent.MovementIncomingWithdrawn)).toEqual([
      {
        player_id: 'enemy',
        movement_id: 'raid',
      },
    ])
  })

  it('tells nobody when the defender cannot see the attack or there is no defender', async () => {
    attack(ENEMY_CITY)
    world.addMovement({
      id: 'empty-raid',
      player_id: 'me',
      action: MovementAction.ATTACK,
      cells: straightPath(HOME, FAR),
      started_at: T0,
      arrive_at: T0 + 20_000,
      troops: [
        {
          code: TroopCode.LEGIONNAIRE,
          count: 2,
        },
      ],
      combat_strategy: CombatStrategy.BALANCED,
    })
    at(T0 + 3_500)

    await haltTroopMovement({
      player_id: 'me',
      movement_id: 'raid',
    })
    await haltTroopMovement({
      player_id: 'me',
      movement_id: 'empty-raid',
    })

    expect(world.eventsNamed(AppEvent.MovementIncomingWithdrawn)).toEqual([])
  })

  it('diverts a route trip that halts', async () => {
    const movement = world.addMovement({
      id: 'trip',
      player_id: 'me',
      action: MovementAction.TRANSPORT,
      cells: straightPath(HOME, FAR),
      started_at: T0,
      arrive_at: T0 + 10_000,
      troops: [
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 2,
        },
      ],
    })
    world.movements.set('trip', MovementEntity.create({
      ...movement,
      route_id: 'route-1',
    }))
    const diverted = vi.spyOn(Factory.getResourceRoutePort(), 'onTripDiverted')
    at(T0 + 3_500)

    await haltTroopMovement({
      player_id: 'me',
      movement_id: 'trip',
    })

    expect(diverted).toHaveBeenCalledWith(expect.objectContaining({
      carriers: [
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 2,
        },
      ],
    }))
  })

  it('redirects a transport into an attack on an enemy city: hostile, incoming alert and fog warning', async () => {
    world.detection.set('enemy', DETECTION_LEVEL_ALERT)
    attack()
    const hostile = vi.spyOn(Factory.getTerritoryPort(), 'onHostileMovementCreated')
    const warned = vi.spyOn(fog, 'onIncomingAttack')
    at(T0 + 3_500)

    const result = await redirectTroopMovement({
      player_id: 'me',
      movement_id: 'raid',
      destination: ENEMY_CITY,
    })

    const movement = world.movements.get('raid')!
    expect(movement.action).toBe(MovementAction.ATTACK)
    expect(movement.combat_strategy).toBe(CombatStrategy.BALANCED)
    expect(movement.destination).toEqual(ENEMY_CITY)
    expect(hostile).toHaveBeenCalledWith(expect.objectContaining({ movement }))
    expect(world.eventsNamed(AppEvent.MovementIncoming)).toContainEqual(expect.objectContaining({
      player_id: 'enemy',
      movement_id: 'raid',
      arrive_at: result.arrive_at,
    }))
    expect(warned).toHaveBeenCalledWith(expect.objectContaining({
      defender_player_id: 'enemy',
      target_city_id: 'enemy-city',
    }))
  })

  it('sends an attack back home as a return and withdraws it from the defender', async () => {
    world.detection.set('enemy', DETECTION_LEVEL_ALERT)
    attack(ENEMY_CITY)
    at(T0 + 3_500)

    await redirectTroopMovement({
      player_id: 'me',
      movement_id: 'raid',
      destination: HOME,
      action: MovementAction.BASE,
    })

    const movement = world.movements.get('raid')!
    expect(movement).toMatchObject({
      action: MovementAction.BASE,
      is_return: true,
      combat_strategy: null,
      concealed: false,
      route_id: null,
    })
    expect(world.eventsNamed(AppEvent.MovementIncomingWithdrawn)).toEqual([
      {
        player_id: 'enemy',
        movement_id: 'raid',
      },
    ])
  })

  it('wants a combat army and a strategy to turn into an interception', async () => {
    world.addMovement({
      id: 'trip',
      player_id: 'me',
      action: MovementAction.TRANSPORT,
      cells: straightPath(HOME, FAR),
      started_at: T0,
      arrive_at: T0 + 10_000,
      troops: [
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 2,
        },
      ],
    })
    world.addMovement({
      id: 'scouting',
      player_id: 'me',
      action: MovementAction.EXPLORE,
      cells: straightPath(HOME, {
        x: 2,
        y: 20,
      }),
      started_at: T0,
      arrive_at: T0 + 10_000,
      troops: [
        {
          code: TroopCode.LEGIONNAIRE,
          count: 3,
        },
      ],
    })
    at(T0 + 3_500)

    await expect(redirectTroopMovement({
      player_id: 'me',
      movement_id: 'trip',
      action: MovementAction.INTERCEPT,
      combat_strategy: CombatStrategy.BALANCED,
      target_movement_id: 'raid',
    })).rejects.toThrow()
    await expect(redirectTroopMovement({
      player_id: 'me',
      movement_id: 'scouting',
      action: MovementAction.INTERCEPT,
      target_movement_id: 'raid',
    })).rejects.toThrow(CombatError.STRATEGY_REQUIRED)
  })
})
