import {
  haltTroopMovement,
  movementControls,
  redirectTroopMovement,
} from '#app/command/troop/movement/control'
import { Factory } from '#adapter/factory'
import { NeutralFogPort } from '#app/test-support/neutral/fog'
import {
  FieldWorld,
  straightPath,
} from '#app/test-support/field-world'
import { BattleEntity } from '#core/combat/entity/battle'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { AppEvent } from '#core/events'
import { FactionCode } from '#core/faction/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopError } from '#core/troop/error'
import { decodePath } from '#core/world/path/encoding'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import { REDIRECT_REGROUP_MS } from '#core/troop/post/constant'

const T0 = 1_000_000
const HOME = {
  x: 2,
  y: 10,
}
const FAR = {
  x: 12,
  y: 10,
}
const CARGO = {
  plastic: 40,
  mushroom: 0,
  plasma: 0,
  water: 10,
}

describe('halt and redirection (slice 068 §3, §5)', () => {
  let world: FieldWorld

  const transport = (overrides: Partial<Parameters<FieldWorld['addMovement']>[0]> = {}) => world.addMovement({
    id: 'm1',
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
    resources: CARGO,
    ...overrides,
  })

  const at = (time: number) => {
    vi.setSystemTime(time)
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: [ 'Date' ] })
    world = new FieldWorld().install()
    Factory.setFogPort(new NeutralFogPort())
    world.addPlayer('me')
    world.addPlayer('enemy', { faction_code: FactionCode.THE_ASH_LITURGY })
    world.addCity('home', 'me', HOME)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  describe('« Halte »', () => {
    it('stops on the last cell entered as a new halt post with the cargo and the order, and takes the slot', async () => {
      transport()
      at(T0 + 3_500)

      const result = await haltTroopMovement({
        player_id: 'me',
        movement_id: 'm1',
      })

      expect(result).toMatchObject({
        joined: 'post',
        coordinates: {
          x: 5,
          y: 10,
        },
      })
      const post = world.posts.get(result.post_id as string)
      expect(post).toMatchObject({
        kind: 'halt',
        stance: 'hold',
        cargo: CARGO,
        resume: {
          action: MovementAction.TRANSPORT,
          destination: FAR,
          origin: HOME,
        },
      })
      expect(world.movements.has('m1')).toBe(false)
      expect(world.stackAt('me', {
        x: 5,
        y: 10,
      })).toEqual({ [TroopCode.LIGHT_TRANSPORTER]: 2 })
      expect(world.jobsNamed('troop.movement.finish:cancel')).toEqual([ { movement_id: 'm1' } ])
      expect(world.jobsNamed('field-post.expire')).toHaveLength(1)
      expect(world.eventsNamed(AppEvent.TroopMovementUpdated)).toContainEqual({
        player_id: 'me',
        movement_id: 'm1',
        event: 'removed',
      })
    })

    it('joins an own post on the cell: cargo added, the stay reset', async () => {
      transport()
      world.addPost({
        id: 'post',
        player_id: 'me',
        coordinates: {
          x: 5,
          y: 10,
        },
        troops: [
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 1,
          },
        ],
        at: T0 - 50_000,
      })
      at(T0 + 3_500)

      const result = await haltTroopMovement({
        player_id: 'me',
        movement_id: 'm1',
      })

      expect(result.post_id).toBe('post')
      expect(world.posts.size).toBe(1)
      expect(world.posts.get('post')?.cargo).toEqual(CARGO)
      expect(world.posts.get('post')?.expires_at).toBeGreaterThan(T0 + 3_500)
      expect(world.stackAt('me', {
        x: 5,
        y: 10,
      })).toEqual({ [TroopCode.LIGHT_TRANSPORTER]: 3 })
    })

    it('steps back to the latest free crossed cell when another player stands on the cell', async () => {
      transport()
      world.addTroops('enemy', {
        x: 5,
        y: 10,
      }, TroopCode.LEGIONNAIRE, 3)
      at(T0 + 3_500)

      const result = await haltTroopMovement({
        player_id: 'me',
        movement_id: 'm1',
      })

      expect(result.coordinates).toEqual({
        x: 4,
        y: 10,
      })
    })

    it('goes back into the departure city when the troops have not left its cell yet', async () => {
      transport()
      at(T0 + 500)

      const result = await haltTroopMovement({
        player_id: 'me',
        movement_id: 'm1',
      })

      expect(result).toMatchObject({
        post_id: null,
        coordinates: HOME,
      })
      expect(world.posts.size).toBe(0)
    })

    it('refuses exchange convoys, attacks in battle and other players\' movements', async () => {
      transport({ exchange_trade_id: 'trade' })
      at(T0 + 3_500)
      await expect(haltTroopMovement({
        player_id: 'me',
        movement_id: 'm1',
      })).rejects.toMatchObject({
        message: TroopError.MOVEMENT_CONTROL_NOT_ALLOWED,
        detail: 'exchange',
      })

      world.addMovement({
        id: 'raid',
        player_id: 'me',
        action: MovementAction.ATTACK,
        cells: straightPath(HOME, FAR),
        started_at: T0,
        arrive_at: T0 + 10_000,
        troops: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 5,
          },
        ],
        combat_strategy: CombatStrategy.BALANCED,
      })
      world.battles.push(BattleEntity.create({
        id: 'battle',
        movement_id: 'raid',
        attacker_player_id: 'me',
        defender_player_id: 'enemy',
        cell_id: world.cellAt(FAR).id,
        target_kind: BattleTargetKind.FIELD,
        target_id: null,
        attacker_strategy: CombatStrategy.BALANCED,
        defender_strategy: CombatStrategy.BALANCED,
        current_round: 1,
        status: 'in_progress',
        winner: null,
        state_json: {} as never,
        round_summaries: [],
        started_at: T0,
        finished_at: null,
      }))
      await expect(haltTroopMovement({
        player_id: 'me',
        movement_id: 'raid',
      })).rejects.toMatchObject({ detail: 'in_battle' })
      expect(await movementControls(world.movements.get('raid')!, 'me')).toEqual({
        can_halt: false,
        can_redirect: false,
        reason: 'in_battle',
      })

      await expect(haltTroopMovement({
        player_id: 'enemy',
        movement_id: 'raid',
      })).rejects.toThrow(TroopError.MOVEMENT_NOT_OWNER)
    })

    it('fails the interceptions aimed at the halted movement with « Cible perdue »', async () => {
      transport()
      world.addMovement({
        id: 'hunter',
        player_id: 'enemy',
        action: MovementAction.INTERCEPT,
        cells: straightPath({
          x: 8,
          y: 14,
        }, {
          x: 8,
          y: 10,
        }),
        started_at: T0,
        arrive_at: T0 + 4_000,
        troops: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 5,
          },
        ],
        combat_strategy: CombatStrategy.BALANCED,
        target_movement_id: 'm1',
      })
      at(T0 + 3_500)

      await haltTroopMovement({
        player_id: 'me',
        movement_id: 'm1',
      })

      expect(world.movements.get('hunter')?.target_movement_id).toBeNull()
      expect(world.interception_reports.map(entry => entry.metadata)).toEqual([
        {
          outcome: 'target_lost',
          target_owner_player_id: 'me',
          x: 8,
          y: 10,
        },
      ])
      expect(world.eventsNamed(AppEvent.InterceptionUpdated)).toContainEqual(expect.objectContaining({
        player_id: 'enemy',
        event: 'missed',
        outcome: 'target_lost',
      }))
    })
  })

  describe('« Modifier »', () => {
    it('keeps the row and its id, starts a new path from the current cell after the regrouping', async () => {
      transport()
      at(T0 + 3_500)

      const result = await redirectTroopMovement({
        player_id: 'me',
        movement_id: 'm1',
        destination: {
          x: 5,
          y: 14,
        },
      })

      const regroup = scaleGameDurationMs(REDIRECT_REGROUP_MS)
      const movement = world.movements.get('m1')!
      expect(result.movement_id).toBe('m1')
      expect(movement.origin).toEqual(HOME)
      expect(movement.started_at).toBe(T0)
      expect(movement.destination).toEqual({
        x: 5,
        y: 14,
      })
      expect(decodePath(movement.path)[0]).toEqual({
        x: 5,
        y: 10,
      })
      expect(movement.leg_started_at).toBe(T0 + 3_500 + regroup)
      expect(movement.leg_start_cost).toBe(0)
      expect(result.arrive_at).toBeGreaterThan(T0 + 3_500 + regroup)
      expect(world.jobsNamed('troop.movement.finish')).toContainEqual(expect.objectContaining({
        movement_id: 'm1',
        execute_at: result.arrive_at,
      }))
      expect(world.eventsNamed(AppEvent.TroopMovementUpdated)).toContainEqual({
        player_id: 'me',
        movement_id: 'm1',
        event: 'redirected',
      })
    })

    it('refuses the current cell: that is « Halte »', async () => {
      transport()
      at(T0 + 3_500)

      await expect(redirectTroopMovement({
        player_id: 'me',
        movement_id: 'm1',
        destination: {
          x: 5,
          y: 10,
        },
      })).rejects.toThrow(TroopError.MOVEMENT_REDIRECT_SAME_CELL)
    })

    it('regroups again on every redirection, with no limit', async () => {
      transport()
      at(T0 + 3_500)
      await redirectTroopMovement({
        player_id: 'me',
        movement_id: 'm1',
        destination: {
          x: 5,
          y: 14,
        },
      })
      at(T0 + 3_600)
      await redirectTroopMovement({
        player_id: 'me',
        movement_id: 'm1',
        destination: {
          x: 5,
          y: 6,
        },
      })

      const movement = world.movements.get('m1')!
      expect(movement.leg_started_at).toBe(T0 + 3_600 + scaleGameDurationMs(REDIRECT_REGROUP_MS))
      // Still regrouping on (5, 10): the new leg starts there.
      expect(decodePath(movement.path)[0]).toEqual({
        x: 5,
        y: 10,
      })
    })
  })
})
