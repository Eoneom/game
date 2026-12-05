import assert from 'node:assert/strict'
import {
  haulTribute,
  launchRevolt,
  setOccupationPolicy,
  setOccupationStrategy,
  withdrawOccupation,
} from '#app/command/occupation/actions'
import { createBattleReports } from '#app/command/communication/report/create-battle'
import { OccupationWorld } from '#app/test-support/occupation-world'
import { CombatError } from '#core/combat/error'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { AppEvent } from '#core/events'
import {
  OCCUPATION_IMMUNITY_MS,
  type OccupationPolicy,
  REVOLT_COOLDOWN_MS,
} from '#core/occupation/constant'
import { OccupationError } from '#core/occupation/error'
import { OutpostType } from '#core/outpost/constant/type'
import { TroopCode } from '#core/troop/constant/code'
import { TroopError } from '#core/troop/error'
import { gameTimeScale } from '#shared/game-time-scale'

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
const HOUR = 60 * 60 * 1000 / gameTimeScale
const CITY = {
  kind: 'city' as const,
  id: 'city-owner',
}
const PLACE = {
  x: 10,
  y: 10,
}
const OCCUPIER_HOME = {
  x: 20,
  y: 10,
}
const OCCUPIER_OUTPOST = {
  x: 15,
  y: 10,
}
const TRIBUTE = {
  plastic: 12_000.6,
  mushroom: 5_000,
  plasma: 300,
  water: 0,
}

const rejects = (promise: Promise<unknown>, code: string) => assert.rejects(promise, (err: Error) => err.message === code)

describe('occupation actions (slice 070 §4, §5.3, §6)', () => {
  let world: OccupationWorld

  beforeEach(() => {
    vi.useFakeTimers({
      now: T0 + HOUR,
      toFake: [ 'Date' ],
    })
    world = new OccupationWorld()
    world.addPlayer('owner')
    world.addPlayer('occupier')
    world.addPlayer('ally')
    world.addPlayer('stranger')
    world.addCity(CITY.id, 'owner', PLACE)
    world.addCity('city-occupier', 'occupier', OCCUPIER_HOME)
    world.addOutpost('outpost-occupier', 'occupier', OCCUPIER_OUTPOST, OutpostType.PERMANENT)
    world.addOutpost('camp-occupier', 'occupier', {
      x: 16,
      y: 10,
    })
    world.addCity('city-ally', 'ally', {
      x: 30,
      y: 10,
    })
    world.install()
    world.addTroops('occupier', PLACE, TroopCode.SHOCK_TROOPER, 12)
    world.addTroops('occupier', PLACE, TroopCode.LIGHT_TRANSPORTER, 2)
    world.occupy({
      id: 'occ-1',
      place: CITY,
      occupier_player_id: 'occupier',
      at: T0,
      tribute: TRIBUTE,
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const occupation = () => world.occupations.get('occ-1')!

  describe('policy', () => {
    it('settles the resistance at the old policy, then switches and reports it to both sides', async () => {
      const saved = await setOccupationPolicy({
        player_id: 'occupier',
        occupation_id: 'occ-1',
        policy: 'heavy',
      })

      assert.equal(saved.policy, 'heavy')
      // One hour at coverage 1 under « Normale »: +2.
      assert.ok(Math.abs(occupation().resistance - 12) < 1e-6)
      assert.equal(occupation().resistance_at, T0 + HOUR)
      assert.equal(world.occupation_reports.length, 2)
      assert.deepEqual(world.occupation_reports.map(entry => [
        entry.metadata.event,
        entry.metadata.previous_policy,
        entry.metadata.policy,
      ]), [
        [
          'policy',
          'normal',
          'heavy',
        ],
        [
          'policy',
          'normal',
          'heavy',
        ],
      ])
    })

    it('changes nothing when the policy is already the one asked', async () => {
      await setOccupationPolicy({
        player_id: 'occupier',
        occupation_id: 'occ-1',
        policy: 'normal',
      })

      assert.equal(occupation().resistance_at, T0)
      assert.equal(world.occupation_reports.length, 0)
    })

    it('refuses the owner, an unknown policy and an ended occupation', async () => {
      await rejects(setOccupationPolicy({
        player_id: 'owner',
        occupation_id: 'occ-1',
        policy: 'light',
      }), OccupationError.NOT_OCCUPIER)
      await rejects(setOccupationPolicy({
        player_id: 'occupier',
        occupation_id: 'occ-1',
        policy: 'brutal' as OccupationPolicy,
      }), OccupationError.NOT_FOUND)
      occupation().ended_at = T0
      await rejects(setOccupationPolicy({
        player_id: 'occupier',
        occupation_id: 'occ-1',
        policy: 'light',
      }), OccupationError.NOT_FOUND)
      await rejects(setOccupationPolicy({
        player_id: 'occupier',
        occupation_id: 'missing',
        policy: 'light',
      }), OccupationError.NOT_FOUND)
    })
  })

  describe('strategy', () => {
    it('changes the garrison strategy for the occupier only', async () => {
      await setOccupationStrategy({
        player_id: 'occupier',
        occupation_id: 'occ-1',
        combat_strategy: CombatStrategy.HOLD_THE_LINE,
      })
      assert.equal(occupation().combat_strategy, CombatStrategy.HOLD_THE_LINE)

      await rejects(setOccupationStrategy({
        player_id: 'owner',
        occupation_id: 'occ-1',
        combat_strategy: CombatStrategy.OPENING_STRIKE,
      }), OccupationError.NOT_OCCUPIER)
      await rejects(setOccupationStrategy({
        player_id: 'occupier',
        occupation_id: 'occ-1',
        combat_strategy: 'reckless' as CombatStrategy,
      }), CombatError.STRATEGY_REQUIRED)
      assert.equal(occupation().combat_strategy, CombatStrategy.HOLD_THE_LINE)
    })
  })

  describe('haul', () => {
    it('loads whole units in order plastic, mushroom, plasma, water up to the carriers, and sends them to an own city', async () => {
      // One light transporter carries 10 000.
      const result = await haulTribute({
        player_id: 'occupier',
        occupation_id: 'occ-1',
        troops: [ {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 1,
        } ],
        destination: OCCUPIER_HOME,
      })

      assert.deepEqual(result.hauled, {
        plastic: 10_000,
        mushroom: 0,
        plasma: 0,
        water: 0,
      })
      assert.ok(Math.abs(occupation().tribute.plastic - 2_000.6) < 1e-6)
      assert.equal(occupation().tribute.mushroom, 5_000)
      assert.equal(occupation().tribute_hauled, 10_000)
      const movement = world.movements.get(result.movement_id)!
      assert.deepEqual(movement.destination, OCCUPIER_HOME)
      assert.deepEqual(movement.resources, result.hauled)
      assert.deepEqual(world.cargoTroops(movement.id), { [TroopCode.LIGHT_TRANSPORTER]: 1 })
      assert.deepEqual(world.stackAt('occupier', PLACE), {
        [TroopCode.SHOCK_TROOPER]: 12,
        [TroopCode.LIGHT_TRANSPORTER]: 1,
      })
    })

    it('may haul to an own permanent outpost', async () => {
      const result = await haulTribute({
        player_id: 'occupier',
        occupation_id: 'occ-1',
        troops: [ {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 2,
        } ],
        destination: OCCUPIER_OUTPOST,
      })

      assert.deepEqual(result.hauled, {
        plastic: 12_000,
        mushroom: 5_000,
        plasma: 300,
        water: 0,
      })
      assert.deepEqual(world.stackAt('occupier', PLACE), { [TroopCode.SHOCK_TROOPER]: 12 })
    })

    it('refuses combat units, an empty order, a camp or a foreign place, an empty tribute and missing carriers', async () => {
      const haul = (troops: { code: TroopCode, count: number }[], destination = OCCUPIER_HOME) => haulTribute({
        player_id: 'occupier',
        occupation_id: 'occ-1',
        troops,
        destination,
      })
      await rejects(haul([ {
        code: TroopCode.SHOCK_TROOPER,
        count: 1,
      } ]), OccupationError.INVALID_HAUL)
      await rejects(haul([ {
        code: TroopCode.LIGHT_TRANSPORTER,
        count: 0,
      } ]), OccupationError.INVALID_HAUL)
      await rejects(haul([ {
        code: TroopCode.LIGHT_TRANSPORTER,
        count: 1,
      } ], {
        x: 16,
        y: 10,
      }), OccupationError.INVALID_HAUL)
      await rejects(haul([ {
        code: TroopCode.LIGHT_TRANSPORTER,
        count: 1,
      } ], {
        x: 30,
        y: 10,
      }), OccupationError.INVALID_HAUL)
      await rejects(haul([ {
        code: TroopCode.LIGHT_TRANSPORTER,
        count: 5,
      } ]), TroopError.NOT_ENOUGH_TROOPS)
      await rejects(haulTribute({
        player_id: 'owner',
        occupation_id: 'occ-1',
        troops: [ {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 1,
        } ],
        destination: PLACE,
      }), OccupationError.NOT_OCCUPIER)

      occupation().tribute = {
        plastic: 0.4,
        mushroom: 0,
        plasma: 0,
        water: 0,
      }
      await rejects(haul([ {
        code: TroopCode.LIGHT_TRANSPORTER,
        count: 1,
      } ]), OccupationError.INVALID_HAUL)
      assert.equal(world.movements.size, 0)
      assert.deepEqual(world.stackAt('occupier', PLACE), {
        [TroopCode.SHOCK_TROOPER]: 12,
        [TroopCode.LIGHT_TRANSPORTER]: 2,
      })
    })
  })

  describe('withdraw', () => {
    it('sends every garrison troop home, the carriers with the tribute they hold, the rest back to the place, and starts the répit', async () => {
      world.ally('alliance-1', [
        'occupier',
        'ally',
      ])
      world.addTroops('ally', PLACE, TroopCode.LEGIONNAIRE, 4)
      // Two transporters carry 20 000: everything but the fraction.
      await withdrawOccupation({
        player_id: 'occupier',
        occupation_id: 'occ-1',
      })

      assert.equal(occupation().end_reason, 'withdrawn')
      assert.equal(occupation().tribute_hauled, 17_300)
      assert.equal(world.stateOf(CITY).immune_until, T0 + HOUR + OCCUPATION_IMMUNITY_MS)
      assert.deepEqual(world.stackAt('occupier', PLACE), {})
      assert.deepEqual(world.stackAt('ally', PLACE), {})
      const [ own ] = world.movementsOf('occupier')
      assert.deepEqual(own.destination, OCCUPIER_HOME)
      assert.deepEqual(own.resources, {
        plastic: 12_000,
        mushroom: 5_000,
        plasma: 300,
        water: 0,
      })
      assert.deepEqual(world.cargoTroops(own.id), {
        [TroopCode.SHOCK_TROOPER]: 12,
        [TroopCode.LIGHT_TRANSPORTER]: 2,
      })
      const [ ally ] = world.movementsOf('ally')
      assert.deepEqual(ally.destination, {
        x: 30,
        y: 10,
      })
      assert.deepEqual(world.cargoTroops(ally.id), { [TroopCode.LEGIONNAIRE]: 4 })
      const ended = world.occupation_reports.filter(entry => entry.metadata.event === 'ended')
      assert.equal(ended.length, 2)
      assert.equal(ended[0].metadata.end_reason, 'withdrawn')
    })

    it('returns the tribute the carriers cannot hold to the place stock, up to its warehouses', async () => {
      world.warehouses.mushroom = 3_000
      occupation().tribute = {
        plastic: 25_000,
        mushroom: 5_000,
        plasma: 0,
        water: 0,
      }

      await withdrawOccupation({
        player_id: 'occupier',
        occupation_id: 'occ-1',
        destination: OCCUPIER_OUTPOST,
      })

      const [ own ] = world.movementsOf('occupier')
      assert.deepEqual(own.destination, OCCUPIER_OUTPOST)
      assert.deepEqual(own.resources, {
        plastic: 20_000,
        mushroom: 0,
        plasma: 0,
        water: 0,
      })
      // 5 000 plastic and 5 000 mushroom left: the mushroom beyond the 3 000 warehouses is lost.
      assert.deepEqual(world.stockAt(PLACE), {
        plastic: 5_000,
        mushroom: 3_000,
        plasma: 0,
        water: 0,
      })
    })

    it('keeps the troops in place when the occupier has no home to go to, the tribute returning to the place', async () => {
      world.cities = world.cities.filter(city => city.player_id !== 'occupier')
      world.outposts = []

      await withdrawOccupation({
        player_id: 'occupier',
        occupation_id: 'occ-1',
      })

      assert.equal(occupation().end_reason, 'withdrawn')
      assert.equal(world.movementsOf('occupier').length, 0)
      assert.equal(world.stockAt(PLACE).plastic, 12_000)
    })

    it('refuses a destination that is not an own home and anyone but the occupier', async () => {
      await rejects(withdrawOccupation({
        player_id: 'occupier',
        occupation_id: 'occ-1',
        destination: {
          x: 30,
          y: 10,
        },
      }), OccupationError.INVALID_HAUL)
      await rejects(withdrawOccupation({
        player_id: 'owner',
        occupation_id: 'occ-1',
      }), OccupationError.NOT_OCCUPIER)
      assert.equal(occupation().ended_at, null)
    })
  })

  describe('revolt', () => {
    it('frees the place when the insurgents win: militia written back without its boost, liberation counted, répit', async () => {
      world.troops.clear()
      world.addTroops('occupier', PLACE, TroopCode.SHOCK_TROOPER, 3)
      world.addTroops('occupier', PLACE, TroopCode.LIGHT_TRANSPORTER, 2)
      world.addTroops('owner', PLACE, TroopCode.LEGIONNAIRE, 20)
      occupation().resistance = 50
      occupation().resistance_at = T0 + HOUR

      const result = await launchRevolt({
        player_id: 'owner',
        occupation_id: 'occ-1',
        combat_strategy: CombatStrategy.OPENING_STRIKE,
      })

      assert.equal(result.insurgents_won, true)
      assert.equal(occupation().end_reason, 'revolt')
      assert.equal(world.stateOf(CITY).immune_until, T0 + HOUR + OCCUPATION_IMMUNITY_MS)
      const battle = world.battles[0]
      assert.equal(battle.id, result.battle_id)
      assert.equal(battle.context, 'revolt')
      assert.equal(battle.state_json.militia_start, 15)
      // The militia that survived is stored unboosted, never above the 10 it had.
      const militia = world.stateOf(CITY).militia
      assert.ok(militia.count <= 10)
      assert.equal(militia.updated_at, T0 + HOUR)
      assert.ok(world.counters.some(counter => counter.player_id === 'owner' && counter.counter === 'liberations'))
      // The garrison carriers go home, the owner's hidden units stay.
      assert.equal(world.stackAt('occupier', PLACE)[TroopCode.SHOCK_TROOPER], undefined)
      assert.ok((world.stackAt('owner', PLACE)[TroopCode.LEGIONNAIRE] ?? 0) > 0)
      const reports = vi.mocked(createBattleReports).mock.calls.at(-1)![0]
      assert.deepEqual(reports.outcome.occupation, {
        mode: null,
        occupation_id: 'occ-1',
        ended: 'revolt',
        resistance_after: 0,
        cooldown_until: null,
      })
      const alerts = (world.eventsNamed(AppEvent.OccupationUpdated) as { player_id: string, alert: string | null }[])
        .filter(event => event.alert === 'revolt')
      assert.deepEqual(alerts.map(event => event.player_id), [ 'occupier' ])
    })

    it('represses a failed revolt: −40 resistance, a 12 h cooldown, the insurgents dead', async () => {
      world.troops.clear()
      world.addTroops('occupier', PLACE, TroopCode.LEGIONNAIRE, 200)
      const hidden = world.addTroops('owner', PLACE, TroopCode.LEGIONNAIRE, 2)
      occupation().resistance = 30
      occupation().resistance_at = T0 + HOUR

      const result = await launchRevolt({
        player_id: 'owner',
        occupation_id: 'occ-1',
        combat_strategy: CombatStrategy.BALANCED,
      })

      assert.equal(result.insurgents_won, false)
      assert.equal(occupation().ended_at, null)
      assert.equal(occupation().resistance, 0)
      assert.equal(occupation().revolt_cooldown_until, T0 + HOUR + REVOLT_COOLDOWN_MS)
      assert.deepEqual(world.stateOf(CITY).militia, {
        count: 0,
        updated_at: T0 + HOUR,
      })
      // The owner's roster row stays at zero (a recruitment may point at it).
      assert.equal(world.troops.get(hidden.id)?.count, 0)
      assert.ok(!world.counters.some(counter => counter.counter === 'liberations'))
    })

    it('refuses the occupier, a revolt inside the cooldown and a missing strategy', async () => {
      await rejects(launchRevolt({
        player_id: 'occupier',
        occupation_id: 'occ-1',
        combat_strategy: CombatStrategy.BALANCED,
      }), OccupationError.NOT_OWNER)
      occupation().revolt_cooldown_until = T0 + 2 * HOUR
      await rejects(launchRevolt({
        player_id: 'owner',
        occupation_id: 'occ-1',
        combat_strategy: CombatStrategy.BALANCED,
      }), OccupationError.REVOLT_COOLDOWN)
      await rejects(launchRevolt({
        player_id: 'owner',
        occupation_id: 'occ-1',
        combat_strategy: undefined as unknown as CombatStrategy,
      }), CombatError.STRATEGY_REQUIRED)
      assert.equal(world.battles.length, 0)
    })

    it('allows a revolt once the cooldown is over', async () => {
      occupation().revolt_cooldown_until = T0 + HOUR
      await launchRevolt({
        player_id: 'owner',
        occupation_id: 'occ-1',
        combat_strategy: CombatStrategy.BALANCED,
      })
      assert.equal(world.battles.length, 1)
    })
  })
})
