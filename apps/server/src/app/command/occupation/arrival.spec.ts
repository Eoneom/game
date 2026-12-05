import assert from 'node:assert/strict'
import { handleOccupiedArrival } from '#app/command/occupation/arrival'
import { liberateOccupiedPlace } from '#app/command/occupation/liberate'
import { createBattleReports } from '#app/command/communication/report/create-battle'
import { straightPath } from '#app/test-support/field-world'
import { OccupationWorld } from '#app/test-support/occupation-world'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { AppEvent } from '#core/events'
import { FactionCode } from '#core/faction/constant/code'
import { OCCUPATION_IMMUNITY_MS } from '#core/occupation/constant'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'

vi.mock('#app/command/combat/apply-battle-outcomes', () => ({
  creditMilitaryValue: vi.fn(async () => undefined),
  recordBattleStats: vi.fn(async () => []),
  notifyBattleObjectives: vi.fn(async () => undefined),
}))

vi.mock('#app/command/communication/report/create-battle', () => ({
  createBattleReports: vi.fn(async () => ({
    attacker_report_id: 'report-attacker',
    defender_report_id: 'report-defender',
    reinforcement_reports: [],
  })),
}))

const T0 = 10_000_000
const AT = T0 + 60_000
const CITY = {
  kind: 'city' as const,
  id: 'city-owner',
}
const PLACE = {
  x: 10,
  y: 10,
}
const OWNER_OTHER = {
  x: 10,
  y: 16,
}
const OCCUPIER_HOME = {
  x: 20,
  y: 10,
}
const ALLY_HOME = {
  x: 4,
  y: 10,
}
const CARGO = {
  plastic: 300,
  mushroom: 50,
  plasma: 0,
  water: 10,
}

describe('arrivals on an occupied place and liberations (slice 070 §3.2, §3.3, §5.4)', () => {
  let world: OccupationWorld

  beforeEach(() => {
    world = new OccupationWorld()
    world.addPlayer('owner')
    world.addPlayer('owner-ally')
    world.addPlayer('occupier', { faction_code: FactionCode.THE_ASH_LITURGY })
    world.addPlayer('occupier-ally', { faction_code: FactionCode.THE_ASH_LITURGY })
    world.addCity(CITY.id, 'owner', PLACE)
    world.addCity('city-owner-2', 'owner', OWNER_OTHER)
    world.addCity('city-occupier', 'occupier', OCCUPIER_HOME)
    world.addCity('city-owner-ally', 'owner-ally', ALLY_HOME)
    world.addCity('city-occupier-ally', 'occupier-ally', {
      x: 25,
      y: 10,
    })
    world.ally('alliance-owner', [
      'owner',
      'owner-ally',
    ])
    world.ally('alliance-occupier', [
      'occupier',
      'occupier-ally',
    ])
    world.install()
    world.occupy({
      id: 'occ-1',
      place: CITY,
      occupier_player_id: 'occupier',
      at: T0,
      tribute: {
        plastic: 100,
        mushroom: 0,
        plasma: 0,
        water: 0,
      },
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const occupation = () => world.occupations.get('occ-1')!

  describe('arrival', () => {
    it('merges the occupier ally reinforcement into the garrison, its cargo into the tribute', async () => {
      world.addTroops('occupier-ally', PLACE, TroopCode.LEGIONNAIRE, 4)
      const movement = world.addMovement({
        id: 'move-1',
        player_id: 'occupier-ally',
        action: MovementAction.REINFORCE,
        cells: straightPath({
          x: 25,
          y: 10,
        }, PLACE),
        started_at: T0,
        arrive_at: AT,
        troops: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 6,
          },
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 1,
          },
        ],
        resources: CARGO,
      })

      assert.equal(await handleOccupiedArrival({
        movement,
        at: AT,
      }), true)

      assert.equal(world.movements.size, 0)
      assert.deepEqual(world.stackAt('occupier-ally', PLACE), {
        [TroopCode.LEGIONNAIRE]: 10,
        [TroopCode.LIGHT_TRANSPORTER]: 1,
      })
      assert.deepEqual(occupation().tribute, {
        plastic: 400,
        mushroom: 50,
        plasma: 0,
        water: 10,
      })
      const removed = world.eventsNamed(AppEvent.TroopMovementUpdated) as { movement_id: string, event: string }[]
      assert.deepEqual(removed.map(event => [
        event.movement_id,
        event.event,
      ]), [ [
        'move-1',
        'removed',
      ] ])
    })

    it('halts the owner combat units on the last cell before the place, with their cargo, and tells the owner', async () => {
      const movement = world.addMovement({
        id: 'move-home',
        player_id: 'owner',
        action: MovementAction.BASE,
        cells: straightPath(OWNER_OTHER, PLACE),
        started_at: T0,
        arrive_at: AT,
        troops: [ {
          code: TroopCode.LEGIONNAIRE,
          count: 8,
        } ],
        resources: CARGO,
      })

      assert.equal(await handleOccupiedArrival({
        movement,
        at: AT,
      }), true)

      const door = {
        x: 10,
        y: 11,
      }
      assert.deepEqual(world.stackAt('owner', door), { [TroopCode.LEGIONNAIRE]: 8 })
      assert.deepEqual(world.stackAt('owner', PLACE), {})
      const [ post ] = [ ...world.posts.values() ]
      assert.equal(post.kind, 'halt')
      assert.deepEqual(post.coordinates, door)
      assert.deepEqual(post.cargo, CARGO)
      assert.equal(world.movements.has('move-home'), false)
      const alerts = (world.eventsNamed(AppEvent.OccupationUpdated) as { player_id: string, alert: string | null }[])
      assert.deepEqual(alerts.map(event => [
        event.player_id,
        event.alert,
      ]), [ [
        'owner',
        'troops_waiting',
      ] ])
    })

    it('turns the owner troops back to where they came from when no cell before the place is free', async () => {
      // Occupier troops hold every cell before the place; the nearest home is the occupied place itself.
      const origin = {
        x: 10,
        y: 12,
      }
      world.addTroops('occupier', origin, TroopCode.LEGIONNAIRE, 1)
      world.addTroops('occupier', {
        x: 10,
        y: 11,
      }, TroopCode.LEGIONNAIRE, 1)
      const movement = world.addMovement({
        id: 'move-home',
        player_id: 'owner',
        action: MovementAction.REINFORCE,
        cells: straightPath(origin, PLACE),
        started_at: T0,
        arrive_at: AT,
        troops: [ {
          code: TroopCode.LEGIONNAIRE,
          count: 3,
        } ],
      })

      assert.equal(await handleOccupiedArrival({
        movement,
        at: AT,
      }), true)

      assert.equal(world.posts.size, 0)
      const [ trip ] = world.movementsOf('owner')
      assert.deepEqual(trip.destination, origin)
      assert.deepEqual(world.cargoTroops(trip.id), { [TroopCode.LEGIONNAIRE]: 3 })
    })

    it('lets non-combat arrivals of the owner, attacks and places without occupation take their usual path', async () => {
      const convoy = world.addMovement({
        id: 'convoy',
        player_id: 'owner',
        action: MovementAction.TRANSPORT,
        cells: straightPath(OWNER_OTHER, PLACE),
        started_at: T0,
        arrive_at: AT,
        troops: [ {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 2,
        } ],
        resources: CARGO,
      })
      assert.equal(await handleOccupiedArrival({
        movement: convoy,
        at: AT,
      }), false)

      const attack = world.addMovement({
        id: 'attack',
        player_id: 'owner-ally',
        action: MovementAction.ATTACK,
        cells: straightPath(ALLY_HOME, PLACE),
        started_at: T0,
        arrive_at: AT,
        troops: [ {
          code: TroopCode.LEGIONNAIRE,
          count: 2,
        } ],
      })
      assert.equal(await handleOccupiedArrival({
        movement: attack,
        at: AT,
      }), false)

      const elsewhere = world.addMovement({
        id: 'elsewhere',
        player_id: 'owner',
        action: MovementAction.BASE,
        cells: straightPath(PLACE, OWNER_OTHER),
        started_at: T0,
        arrive_at: AT,
        troops: [ {
          code: TroopCode.LEGIONNAIRE,
          count: 2,
        } ],
      })
      assert.equal(await handleOccupiedArrival({
        movement: elsewhere,
        at: AT,
      }), false)
      assert.equal(world.movements.size, 3)
      assert.equal(world.posts.size, 0)
    })
  })

  describe('liberation', () => {
    const liberation = (player_id: string, from: { x: number, y: number }, count: number) => world.addMovement({
      id: `liberate-${player_id}`,
      player_id,
      action: MovementAction.ATTACK,
      cells: straightPath(from, PLACE),
      started_at: T0,
      arrive_at: AT,
      troops: [ {
        code: TroopCode.LEGIONNAIRE,
        count,
      } ],
      combat_strategy: CombatStrategy.OPENING_STRIKE,
    })

    it('an ally of the owner liberates the place with the militia: the helper goes home, both count a liberation', async () => {
      world.addTroops('occupier', PLACE, TroopCode.SHOCK_TROOPER, 3)
      liberation('owner-ally', ALLY_HOME, 40)

      await liberateOccupiedPlace({
        movement_id: 'liberate-owner-ally',
        occupation_id: 'occ-1',
        at: AT,
      })

      assert.equal(occupation().end_reason, 'liberated')
      assert.equal(world.stateOf(CITY).immune_until, AT + OCCUPATION_IMMUNITY_MS)
      const battle = world.battles[0]
      assert.equal(battle.context, 'liberation')
      assert.equal(battle.attacker_player_id, 'owner-ally')
      assert.equal(battle.attacker_strategy, CombatStrategy.OPENING_STRIKE)
      assert.equal(world.movements.has('liberate-owner-ally'), false)
      const [ trip ] = world.movementsOf('owner-ally')
      assert.deepEqual(trip.destination, ALLY_HOME)
      assert.ok((world.cargoTroops(trip.id)[TroopCode.LEGIONNAIRE] ?? 0) > 0)
      assert.deepEqual(world.counters.filter(counter => counter.counter === 'liberations').map(counter => counter.player_id).sort(), [
        'owner',
        'owner-ally',
      ])
      assert.deepEqual(vi.mocked(createBattleReports).mock.calls.at(-1)![0].attacker_helpers, [
        'owner',
        'owner-ally',
      ])
    })

    it('the owner liberating their own place keeps the surviving army in it', async () => {
      world.addTroops('occupier', PLACE, TroopCode.SHOCK_TROOPER, 3)
      liberation('owner', OWNER_OTHER, 40)

      await liberateOccupiedPlace({
        movement_id: 'liberate-owner',
        occupation_id: 'occ-1',
        at: AT,
      })

      assert.equal(occupation().end_reason, 'liberated')
      assert.equal(world.movementsOf('owner').length, 0)
      assert.ok((world.stackAt('owner', PLACE)[TroopCode.LEGIONNAIRE] ?? 0) > 0)
    })

    it('a beaten liberation retreats home and the garrison holds with a lower resistance', async () => {
      world.addTroops('occupier', PLACE, TroopCode.LEGIONNAIRE, 300)
      occupation().resistance = 60
      occupation().resistance_at = AT
      liberation('owner-ally', ALLY_HOME, 1)

      await liberateOccupiedPlace({
        movement_id: 'liberate-owner-ally',
        occupation_id: 'occ-1',
        at: AT,
      })

      assert.equal(occupation().ended_at, null)
      assert.equal(occupation().resistance, 20)
      assert.equal(world.movements.has('liberate-owner-ally'), false)
      assert.ok(!world.counters.some(counter => counter.counter === 'liberations'))
      const alerts = (world.eventsNamed(AppEvent.OccupationUpdated) as { player_id: string, alert: string | null }[])
        .filter(event => event.alert !== null)
      assert.deepEqual(alerts.map(event => [
        event.player_id,
        event.alert,
      ]), [ [
        'occupier',
        'liberation',
      ] ])
    })

    it('an army arriving after the occupation ended turns back home with its cargo', async () => {
      occupation().ended_at = T0 + 1
      occupation().end_reason = 'withdrawn'
      const movement = liberation('owner-ally', ALLY_HOME, 5)

      await liberateOccupiedPlace({
        movement_id: movement.id,
        occupation_id: 'occ-1',
        at: AT,
      })

      assert.equal(world.battles.length, 0)
      assert.equal(world.movements.has(movement.id), false)
      const [ trip ] = world.movementsOf('owner-ally')
      assert.deepEqual(trip.origin, PLACE)
      assert.deepEqual(trip.destination, ALLY_HOME)
      assert.deepEqual(world.cargoTroops(trip.id), { [TroopCode.LEGIONNAIRE]: 5 })
    })
  })
})
