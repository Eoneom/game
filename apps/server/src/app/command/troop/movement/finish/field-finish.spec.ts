import assert from 'node:assert/strict'
import { Factory } from '#adapter/factory'
import { finishTroopAmbushMovement } from '#app/command/troop/movement/finish/ambush'
import { finishTroopInterceptMovement } from '#app/command/troop/movement/finish/intercept'
import { finishTroopSupportMovement } from '#app/command/troop/movement/finish/support'
import {
  FieldWorld,
  straightPath,
} from '#app/test-support/field-world'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { AppEvent } from '#core/events'
import { FactionCode } from '#core/faction/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopError } from '#core/troop/error'

const T0 = 1_000_000
const HOME = {
  x: 2,
  y: 10,
}
const FAR = {
  x: 12,
  y: 10,
}
const MEET = {
  x: 7,
  y: 4,
}

describe('field movement finishes: support, intercept, ambush (slices 056, 068)', () => {
  let world: FieldWorld
  let reinforcement_reports: { report: { player_id: string, troops: unknown }, owner_player_id: string }[]
  let stationed_calls: unknown[]

  beforeEach(() => {
    reinforcement_reports = []
    stationed_calls = []
    world = new FieldWorld()
    world.addPlayer('member')
    world.addPlayer('host')
    world.addPlayer('foe', { faction_code: FactionCode.THE_SYMBIOSIS })
    world.addPlayer('bot', { system_controlled: true })
    world.addCity('city-member', 'member', HOME)
    world.addCity('city-host', 'host', FAR)
    world.addCity('city-foe', 'foe', {
      x: 12,
      y: 20,
    })
    world.addCity('city-bot', 'bot', {
      x: 20,
      y: 20,
    })
    world.install()
    const repository = Factory.getRepository() as unknown as Record<string, Record<string, unknown>>
    repository.report.createReinforcementReport = async (entry: typeof reinforcement_reports[number]) => {
      reinforcement_reports.push(entry)
    }
    repository.troop.listInCell = async ({
      cell_id,
      player_id,
    }: { cell_id: string, player_id: string }) => [ ...world.troops.values() ]
      .filter(troop => troop.cell_id === cell_id && troop.player_id === player_id && troop.movement_id === null)
    vi.spyOn(Factory.getGuildPort(), 'onStationed').mockImplementation(async (args: unknown) => {
      stationed_calls.push(args)
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('support', () => {
    const support = (to: { x: number, y: number }) => world.addMovement({
      id: 'support-1',
      player_id: 'member',
      action: MovementAction.SUPPORT,
      cells: straightPath(HOME, to),
      started_at: T0,
      arrive_at: T0 + 10_000,
      troops: [ {
        code: TroopCode.BUILDERS_ENGINEER,
        count: 4,
      } ],
    })

    it('stations the team in a same-faction city, reports it to the host and tells the guild board', async () => {
      world.addTroops('member', FAR, TroopCode.BUILDERS_ENGINEER, 2)
      support(FAR)

      const result = await finishTroopSupportMovement({
        player_id: 'member',
        movement_id: 'support-1',
        arrived_at: T0 + 10_000,
      })

      assert.equal(result.outcome, 'stationed')
      assert.deepEqual(world.stackAt('member', FAR), { [TroopCode.BUILDERS_ENGINEER]: 6 })
      assert.equal(world.movements.size, 0)
      assert.equal(reinforcement_reports.length, 1)
      assert.equal(reinforcement_reports[0].report.player_id, 'host')
      assert.equal(reinforcement_reports[0].owner_player_id, 'member')
      assert.ok(result.outcome === 'stationed' && result.report_id === (reinforcement_reports[0].report as unknown as { id: string }).id)
      assert.deepEqual(stationed_calls, [ {
        player_id: 'member',
        city_id: 'city-host',
        arrived_at: T0 + 10_000,
      } ])
    })

    it('joins the garrison of an own city without a report', async () => {
      world.addCity('city-member-2', 'member', {
        x: 2,
        y: 16,
      })
      support({
        x: 2,
        y: 16,
      })

      const result = await finishTroopSupportMovement({
        player_id: 'member',
        movement_id: 'support-1',
        arrived_at: T0 + 10_000,
      })

      assert.ok(result.outcome === 'stationed' && result.report_id === null)
      assert.equal(reinforcement_reports.length, 0)
    })

    it('brings the team back from a city of another faction, a system player or an empty cell', async () => {
      for (const target of [
        {
          x: 12,
          y: 20,
        },
        {
          x: 20,
          y: 20,
        },
        {
          x: 15,
          y: 15,
        },
      ]) {
        world.movements.clear()
        world.troops.clear()
        support(target)
        const result = await finishTroopSupportMovement({
          player_id: 'member',
          movement_id: 'support-1',
          arrived_at: T0 + 10_000,
        })
        assert.equal(result.outcome, 'returned')
        const [ back ] = [ ...world.movements.values() ]
        assert.deepEqual(back.destination, HOME)
        assert.deepEqual(back.origin, target)
      }
      assert.equal(reinforcement_reports.length, 0)
      assert.equal(stationed_calls.length, 0)
    })

    it('refuses to finish another player movement', async () => {
      support(FAR)
      await assert.rejects(finishTroopSupportMovement({
        player_id: 'host',
        movement_id: 'support-1',
        arrived_at: T0 + 10_000,
      }), (err: Error) => err.message === TroopError.MOVEMENT_NOT_OWNER)
    })
  })

  describe('intercept', () => {
    /** A convoy of the foe along row 4, entering MEET 5 s after T0 (one cell a second). */
    const target = () => world.addMovement({
      id: 'convoy',
      player_id: 'foe',
      action: MovementAction.TRANSPORT,
      cells: straightPath({
        x: 2,
        y: 4,
      }, {
        x: 12,
        y: 4,
      }),
      started_at: T0,
      arrive_at: T0 + 10_000,
      troops: [ {
        code: TroopCode.LIGHT_TRANSPORTER,
        count: 2,
      } ],
    })
    const interceptor = (target_movement_id: string | null) => world.addMovement({
      id: 'interceptor',
      player_id: 'member',
      action: MovementAction.INTERCEPT,
      cells: straightPath({
        x: 7,
        y: 10,
      }, MEET),
      started_at: T0,
      arrive_at: T0 + 2_000,
      troops: [ {
        code: TroopCode.LEGIONNAIRE,
        count: 5,
      } ],
      combat_strategy: CombatStrategy.OPENING_STRIKE,
      target_movement_id,
    })

    it('waits on the meeting cell as an intercept post when the target has it ahead', async () => {
      target()
      interceptor('convoy')

      await finishTroopInterceptMovement({
        player_id: 'member',
        movement_id: 'interceptor',
        arrived_at: T0 + 2_000,
      })

      const [ post ] = [ ...world.posts.values() ]
      assert.equal(post.stance, 'intercept')
      assert.equal(post.intercept_movement_id, 'convoy')
      assert.equal(post.intercept_meet_at, T0 + 5_000)
      assert.equal(post.combat_strategy, CombatStrategy.OPENING_STRIKE)
      assert.deepEqual(world.stackAt('member', MEET), { [TroopCode.LEGIONNAIRE]: 5 })
      assert.deepEqual(world.jobsNamed('field.encounter'), [ {
        movement_id: 'convoy',
        x: MEET.x,
        y: MEET.y,
        execute_at: T0 + 5_000,
      } ])
      assert.equal(world.interception_reports.length, 0)
      const updates = world.eventsNamed(AppEvent.InterceptionUpdated) as { event: string }[]
      assert.deepEqual(updates.map(update => update.event), [ 'waiting' ])
    })

    it('holds the cell and reports « too late » when the target already went past', async () => {
      target()
      interceptor('convoy')

      await finishTroopInterceptMovement({
        player_id: 'member',
        movement_id: 'interceptor',
        arrived_at: T0 + 6_000,
      })

      const [ post ] = [ ...world.posts.values() ]
      assert.notEqual(post.stance, 'intercept')
      assert.equal(world.interception_reports.length, 1)
      assert.equal(world.interception_reports[0].metadata.outcome, 'too_late')
    })

    it('reports a lost target when it arrived or is gone', async () => {
      interceptor('vanished')

      await finishTroopInterceptMovement({
        player_id: 'member',
        movement_id: 'interceptor',
        arrived_at: T0 + 2_000,
      })

      assert.equal(world.interception_reports[0].metadata.outcome, 'target_lost')
      assert.equal(world.posts.size, 1)
    })

    it('goes home when the meeting cell is held by someone else', async () => {
      target()
      world.addTroops('foe', MEET, TroopCode.LEGIONNAIRE, 1)
      interceptor('convoy')

      await finishTroopInterceptMovement({
        player_id: 'member',
        movement_id: 'interceptor',
        arrived_at: T0 + 2_000,
      })

      assert.equal(world.posts.size, 0)
      const back = [ ...world.movements.values() ].filter(movement => movement.player_id === 'member')
      assert.equal(back.length, 1)
      assert.deepEqual(back[0].destination, HOME)
      assert.equal(world.interception_reports[0].metadata.outcome, 'cell_taken')
    })
  })

  describe('ambush', () => {
    const ambusher = () => world.addMovement({
      id: 'ambusher',
      player_id: 'member',
      action: MovementAction.AMBUSH,
      cells: straightPath(HOME, {
        x: 6,
        y: 10,
      }),
      started_at: T0,
      arrive_at: T0 + 4_000,
      troops: [ {
        code: TroopCode.LEGIONNAIRE,
        count: 3,
      } ],
      combat_strategy: CombatStrategy.HOLD_THE_LINE,
    })

    it('sets an ambush post on the destination with the movement strategy', async () => {
      ambusher()

      await finishTroopAmbushMovement({
        player_id: 'member',
        movement_id: 'ambusher',
        arrived_at: T0 + 4_000,
      })

      const [ post ] = [ ...world.posts.values() ]
      assert.deepEqual(post.coordinates, {
        x: 6,
        y: 10,
      })
      assert.equal(post.stance, 'ambush')
      assert.equal(post.combat_strategy, CombatStrategy.HOLD_THE_LINE)
      assert.equal(world.movements.size, 0)
    })

    it('falls back to the previous free cell of its path when the destination is taken', async () => {
      world.addTroops('foe', {
        x: 6,
        y: 10,
      }, TroopCode.LEGIONNAIRE, 1)
      ambusher()

      await finishTroopAmbushMovement({
        player_id: 'member',
        movement_id: 'ambusher',
        arrived_at: T0 + 4_000,
      })

      const [ post ] = [ ...world.posts.values() ]
      assert.deepEqual(post.coordinates, {
        x: 5,
        y: 10,
      })
      assert.equal(post.stance, 'ambush')
    })

    it('goes home when no cell of the path is free', async () => {
      for (const x of [
        2,
        3,
        4,
        5,
        6,
      ]) {
        world.addTroops('foe', {
          x,
          y: 10,
        }, TroopCode.LEGIONNAIRE, 1)
      }
      world.cities = world.cities.filter(city => city.id !== 'city-member')
      world.addCity('city-member-far', 'member', {
        x: 2,
        y: 30,
      })
      ambusher()

      await finishTroopAmbushMovement({
        player_id: 'member',
        movement_id: 'ambusher',
        arrived_at: T0 + 4_000,
      })

      assert.equal(world.posts.size, 0)
      const [ back ] = [ ...world.movements.values() ]
      assert.deepEqual(back.destination, {
        x: 2,
        y: 30,
      })
    })
  })
})
