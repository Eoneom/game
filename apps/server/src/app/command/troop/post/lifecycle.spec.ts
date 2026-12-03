import { Factory } from '#adapter/factory'
import {
  advanceFromPost,
  expireFieldPost,
  extendPost,
  returnFromPost,
} from '#app/command/troop/post/actions'
import { createTroopMovement } from '#app/command/troop/movement/create'
import { MapWorld } from '#app/test-support/map-world'
import { AppService } from '#app/service'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { AppEvent } from '#core/events'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { MovementEntity } from '#core/troop/movement/entity'
import { FIELD_POST_MAX_STAY_MS } from '#core/troop/post/constant'
import { FieldPostError } from '#core/troop/post/error'

vi.mock('#app/command/troop/movement/create', () => ({ createTroopMovement: vi.fn(async () => ({ movement_id: 'hop-1' })) }))

const EMPTY = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

/** Reconnaissances (slice 064 §5): arrival, « Avancer vers… », « Rentrer », « Prolonger », expiry and dangers. */
describe('field post lifecycle (slice 064)', () => {
  let world: MapWorld
  const AT = 10_000_000
  const FIELD = {
    x: 20,
    y: 20,
  }

  const explore = (destination = FIELD, code = TroopCode.EXPLORER, player_id = 'me') => {
    const movement = MovementEntity.create({
      id: `m-${world.movements.size + 1}`,
      player_id,
      action: MovementAction.EXPLORE,
      origin: {
        x: 10,
        y: 10,
      },
      destination,
    })
    world.movements.set(movement.id, movement)
    const troop = world.addTroops(player_id, destination, code, 2, movement.id)
    return {
      movement,
      troops: [ troop ],
    }
  }

  const stay = async (destination = FIELD, code = TroopCode.EXPLORER, cargo = EMPTY, at = AT) => {
    const {
      movement, troops,
    } = explore(destination, code)
    return Factory.getFogPort().stay({
      movement,
      troops,
      cargo,
      at,
    })
  }

  beforeEach(() => {
    vi.mocked(createTroopMovement).mockClear()
    world = new MapWorld().install()
    world.addPlayer('me')
    world.addPlayer('enemy')
    world.addCity('home', 'me', {
      x: 10,
      y: 10,
    })
    world.addCity('far-home', 'me', {
      x: 35,
      y: 35,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('arrival', () => {
    it('keeps a scout-only party on the cell: troops merged, movement gone, post for 24 h, expiry job', async () => {
      const post = await stay()

      expect(post).toMatchObject({
        kind: 'reconnaissance',
        stance: 'hold',
        coordinates: FIELD,
        arrived_at: AT,
        expires_at: AT + FIELD_POST_MAX_STAY_MS,
      })
      expect(world.movements.size).toBe(0)
      expect([ ...world.troops.values() ].map(troop => [
        troop.cell_id,
        troop.movement_id,
        troop.count,
      ])).toEqual([
        [
          world.cellAt(FIELD).id,
          null,
          2,
        ],
      ])
      expect(world.jobs).toEqual([
        {
          name: 'field-post.expire',
          args: {
            post_id: post?.id,
            execute_at: AT + FIELD_POST_MAX_STAY_MS,
          },
        },
      ])
      expect(world.eventsNamed(AppEvent.FieldPostUpdated)).toEqual([ expect.objectContaining({ event: 'arrived' }) ])
      expect(world.eventsNamed(AppEvent.WorldVisionChanged)).toHaveLength(1)
    })

    it('sends home a mixed party, a party with cargo, and any party on a settlement or beside foreign troops', async () => {
      expect(await stay(FIELD, TroopCode.LEGIONNAIRE)).toBeNull()
      expect(await stay(FIELD, TroopCode.EXPLORER, {
        ...EMPTY,
        plastic: 10,
      })).toBeNull()
      world.addOutpost('camp', 'enemy', {
        x: 25,
        y: 25,
      })
      expect(await stay({
        x: 25,
        y: 25,
      })).toBeNull()
      world.addTroops('enemy', {
        x: 26,
        y: 26,
      }, TroopCode.LEGIONNAIRE, 4)
      expect(await stay({
        x: 26,
        y: 26,
      })).toBeNull()
      expect(world.posts.size).toBe(0)
    })

    it('a second party on the same cell joins the post and resets its stay', async () => {
      const first = await stay()
      const second = await stay(FIELD, TroopCode.EXPLORER, EMPTY, AT + 5_000)

      expect(world.posts.size).toBe(1)
      expect(second?.id).toBe(first?.id)
      expect(second?.expires_at).toBe(AT + 5_000 + FIELD_POST_MAX_STAY_MS)
      expect([ ...world.troops.values() ].reduce((total, troop) => total + troop.count, 0)).toBe(4)
    })

    it('holds one movement slot', async () => {
      await stay()
      const capacity = await AppService.getMovementCapacity({ player_id: 'me' })
      expect(capacity.posts).toBe(1)
    })
  })

  describe('actions', () => {
    it('« Avancer vers… » with the whole stack: the post goes before the movement takes its slot, a hop is counted', async () => {
      const post = await stay()
      await advanceFromPost({
        player_id: 'me',
        post_id: post?.id as string,
        destination: {
          x: 22,
          y: 20,
        },
      })

      expect(createTroopMovement).toHaveBeenCalledWith(expect.objectContaining({
        action: MovementAction.EXPLORE,
        origin: FIELD,
        from_post: true,
        move_troops: [
          {
            code: TroopCode.EXPLORER,
            count: 2,
          },
        ],
      }))
      expect(world.posts.size).toBe(0)
      expect(world.counters.filter(entry => entry.counter === 'reconnaissance_hops')).toHaveLength(1)
    })

    it('« Avancer vers… » with part of the stack keeps the post', async () => {
      const post = await stay()
      await advanceFromPost({
        player_id: 'me',
        post_id: post?.id as string,
        destination: {
          x: 22,
          y: 20,
        },
        troops: [
          {
            code: TroopCode.EXPLORER,
            count: 1,
          },
        ],
      })

      expect(world.posts.size).toBe(1)
    })

    it('refuses its own cell without a visible site, and another player\'s post', async () => {
      const post = await stay()
      await expect(advanceFromPost({
        player_id: 'me',
        post_id: post?.id as string,
        destination: FIELD,
      })).rejects.toThrow(FieldPostError.SAME_CELL)
      await expect(extendPost({
        player_id: 'enemy',
        post_id: post?.id as string,
      })).rejects.toThrow(FieldPostError.NOT_FOUND)
    })

    it('allows its own cell when a site is visible there (the short local expedition)', async () => {
      world.addPublicSite('site', FIELD)
      const post = await stay()
      await advanceFromPost({
        player_id: 'me',
        post_id: post?.id as string,
        destination: FIELD,
      })
      expect(vi.mocked(createTroopMovement).mock.calls[0][0].local_duration_ms).toBeGreaterThan(0)
    })

    it('« Rentrer » goes to the nearest own city by default, or to the chosen place', async () => {
      const post = await stay()
      await returnFromPost({
        player_id: 'me',
        post_id: post?.id as string,
      })
      const [ movement ] = [ ...world.movements.values() ]
      expect(movement.destination).toEqual({
        x: 10,
        y: 10,
      })
      expect(movement.is_return).toBe(true)
      expect(world.posts.size).toBe(0)

      const second = await stay()
      await returnFromPost({
        player_id: 'me',
        post_id: second?.id as string,
        location_id: 'far-home',
      })
      expect([ ...world.movements.values() ].map(entry => entry.destination)).toContainEqual({
        x: 35,
        y: 35,
      })
      const third = await stay()
      await expect(returnFromPost({
        player_id: 'me',
        post_id: third?.id as string,
        location_id: 'not-mine',
      })).rejects.toThrow(FieldPostError.INVALID_HOME)
    })

    it('« Prolonger » resets the stay to now + 24 h', async () => {
      const post = await stay()
      const extended = await extendPost({
        player_id: 'me',
        post_id: post?.id as string,
      })
      expect(extended.expires_at).toBeGreaterThan(AT + FIELD_POST_MAX_STAY_MS)
    })

    it('expiry sends the scouts home, unless the post was extended meanwhile', async () => {
      const post = await stay()
      await expireFieldPost({
        post_id: post?.id as string,
        at: AT + 1_000,
      })
      expect(world.posts.size).toBe(1)

      await expireFieldPost({
        post_id: post?.id as string,
        at: AT + FIELD_POST_MAX_STAY_MS,
      })
      expect(world.posts.size).toBe(0)
      expect(world.eventsNamed(AppEvent.FieldPostUpdated).at(-1)).toMatchObject({ event: 'expired' })
      expect([ ...world.movements.values() ][0].destination).toEqual({
        x: 10,
        y: 10,
      })
    })

    it('a player with no settlement left loses the scouts', async () => {
      const post = await stay()
      world.cities = []
      await returnFromPost({
        player_id: 'me',
        post_id: post?.id as string,
      })
      expect(world.troops.size).toBe(0)
      expect(world.eventsNamed(AppEvent.FieldPostUpdated).at(-1)).toMatchObject({ event: 'lost' })
    })

    it('a hop returns to the nearest own city, never to its field origin', async () => {
      const movement = MovementEntity.create({
        id: 'hop',
        player_id: 'me',
        action: MovementAction.EXPLORE,
        origin: FIELD,
        destination: {
          x: 30,
          y: 30,
        },
      })
      expect(await Factory.getFogPort().returnHome({ movement })).toEqual({
        x: 35,
        y: 35,
      })
    })
  })

  describe('dangers', () => {
    it('another player\'s camp on the cell sends the scouts home; an own camp takes them in', async () => {
      await stay()
      await Factory.getFogPort().onOutpostCreated({
        player_id: 'enemy',
        cell_id: world.cellAt(FIELD).id,
        coordinates: FIELD,
        at: AT + 1,
      })
      expect(world.posts.size).toBe(0)
      expect([ ...world.movements.values() ]).toHaveLength(1)

      const own = {
        x: 22,
        y: 22,
      }
      await stay(own)
      await Factory.getFogPort().onOutpostCreated({
        player_id: 'me',
        cell_id: world.cellAt(own).id,
        coordinates: own,
        at: AT + 2,
      })
      expect(world.posts.size).toBe(0)
      expect([ ...world.troops.values() ].filter(troop => troop.cell_id === world.cellAt(own).id)).toHaveLength(1)
    })

    it('a wiped stack ends the post; survivors keep it', async () => {
      await stay()
      const battle = {
        attacker_player_id: 'enemy',
        defender_player_id: 'me',
        origin: {
          x: 30,
          y: 30,
        },
        destination: FIELD,
        destination_cell_id: world.cellAt(FIELD).id,
        target_kind: BattleTargetKind.FIELD,
        captured: null,
        destroyed_outpost: false,
        at: AT + 3,
      }
      await Factory.getFogPort().onBattleFinished(battle)
      expect(world.posts.size).toBe(1)

      world.troops.clear()
      await Factory.getFogPort().onBattleFinished(battle)
      expect(world.posts.size).toBe(0)
      expect(world.eventsNamed(AppEvent.FieldPostUpdated).at(-1)).toMatchObject({ event: 'lost' })
    })
  })
})
