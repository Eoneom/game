import { Factory } from '#app/factory'
import { NeutralFogPort } from '#app/test-support/neutral/fog'
import { AppService } from '#app/service'
import { TroopMovementEstimateQuery } from '#app/query/troop/movement/estimate'
import {
  FieldWorld,
  straightPath,
} from '#app/test-support/field-world'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { FactionCode } from '#core/faction/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { InterceptError } from '#core/troop/interception/error'
import { REDIRECT_REGROUP_MS } from '#core/troop/post/constant'
import { MapKnowledge } from '#core/world/fog/knowledge'
import { scaleGameDurationMs } from '#shared/game-time-scale'

const T0 = 1_000_000
const HOUR = 3_600_000

/** The estimate's slice 068 previews: « Modifier » from the current cell, an interception's meeting cell. */
describe('movement estimate for redirections and interceptions (slice 068 §5, §6.2)', () => {
  let world: FieldWorld
  let query: TroopMovementEstimateQuery

  beforeEach(() => {
    vi.useFakeTimers({ toFake: [ 'Date' ] })
    vi.setSystemTime(T0 + 3_500)
    world = new FieldWorld().install()
    query = new TroopMovementEstimateQuery()
    Factory.setFogPort(new NeutralFogPort())
    world.addPlayer('me')
    world.addPlayer('enemy', { faction_code: FactionCode.THE_ASH_LITURGY })
    vi.spyOn(AppService, 'getTacticalPropulsionLevel').mockResolvedValue(0)
    vi.spyOn(AppService, 'getRelicSpeedMultiplier').mockResolvedValue(1)
    vi.spyOn(AppService, 'getGuildSpeedMultiplier').mockResolvedValue(1)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('previews a redirection from the last cell entered, regrouping included in the duration', async () => {
    world.addMovement({
      id: 'm1',
      player_id: 'me',
      action: MovementAction.TRANSPORT,
      cells: straightPath({
        x: 2,
        y: 10,
      }, {
        x: 12,
        y: 10,
      }),
      started_at: T0,
      arrive_at: T0 + 10_000,
      troops: [
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 1,
        },
      ],
    })

    const estimate = await query.run({
      player_id: 'me',
      origin: {
        x: 2,
        y: 10,
      },
      destination: {
        x: 5,
        y: 14,
      },
      movement_id: 'm1',
      troop_codes: [ TroopCode.LIGHT_TRANSPORTER ],
    })

    const regroup = scaleGameDurationMs(REDIRECT_REGROUP_MS) / 1000
    expect(estimate.path[0]).toEqual([
      5,
      10,
    ])
    expect(estimate.route.steps).toBe(4)
    expect(estimate.regroup).toBe(regroup)
    expect(estimate.duration).toBeGreaterThan(regroup)
    expect(estimate.interception).toBeNull()
  })

  it('refuses a preview of another player\'s movement', async () => {
    world.addMovement({
      id: 'theirs',
      player_id: 'enemy',
      action: MovementAction.TRANSPORT,
      cells: straightPath({
        x: 2,
        y: 10,
      }, {
        x: 12,
        y: 10,
      }),
      started_at: T0,
      arrive_at: T0 + 10_000,
      troops: [
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 1,
        },
      ],
    })

    await expect(query.run({
      player_id: 'me',
      origin: {
        x: 2,
        y: 10,
      },
      destination: {
        x: 5,
        y: 14,
      },
      movement_id: 'theirs',
      troop_codes: [ TroopCode.LIGHT_TRANSPORTER ],
    })).rejects.toThrow()
  })

  describe('« Intercepter »', () => {
    const prey = (arrive_in: number) => world.addMovement({
      id: 'prey',
      player_id: 'enemy',
      action: MovementAction.TRANSPORT,
      cells: straightPath({
        x: 2,
        y: 20,
      }, {
        x: 30,
        y: 20,
      }),
      started_at: T0,
      arrive_at: T0 + arrive_in,
      troops: [
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 1,
        },
      ],
    })

    it('computes the meeting cell on the target\'s path, reached before the target', async () => {
      prey(28 * HOUR)

      const estimate = await query.run({
        player_id: 'me',
        origin: {
          x: 20,
          y: 16,
        },
        action: MovementAction.INTERCEPT,
        target_movement_id: 'prey',
        troop_codes: [ TroopCode.LEGIONNAIRE ],
        troops: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 10,
          },
        ],
      })

      expect(estimate.intercept_error).toBeNull()
      expect(estimate.interception).not.toBeNull()
      const interception = estimate.interception!
      expect(interception.coordinates.y).toBe(20)
      expect(interception.arrive_at).toBeLessThan(interception.meet_at)
      expect(interception.wait_ms).toBe(interception.meet_at - interception.arrive_at)
      expect(estimate.path[estimate.path.length - 1]).toEqual([
        interception.coordinates.x,
        interception.coordinates.y,
      ])
    })

    it('searches the meeting cell and plans the path with the interceptor\'s known cells, read once (slice 064)', async () => {
      prey(28 * HOUR)
      const known = MapKnowledge.fromIndices([ 7 ])
      const knownCells = vi.spyOn(Factory.getFogPort(), 'knownCells').mockResolvedValue(known)
      const reach = vi.spyOn(Factory.getRoutePort(), 'reach')
      const plan = vi.spyOn(Factory.getRoutePort(), 'plan')

      const estimate = await query.run({
        player_id: 'me',
        origin: {
          x: 20,
          y: 16,
        },
        action: MovementAction.INTERCEPT,
        target_movement_id: 'prey',
        troop_codes: [ TroopCode.LEGIONNAIRE ],
      })

      expect(estimate.interception).not.toBeNull()
      expect(knownCells).toHaveBeenCalledTimes(1)
      expect(knownCells).toHaveBeenCalledWith('me')
      expect(reach).toHaveBeenCalledWith(expect.objectContaining({ known }))
      expect(plan).toHaveBeenCalledWith(expect.objectContaining({ known }))
    })

    it('answers « too_slow » when no cell ahead can be reached in time', async () => {
      prey(10_000)

      const estimate = await query.run({
        player_id: 'me',
        origin: {
          x: 20,
          y: 30,
        },
        action: MovementAction.INTERCEPT,
        target_movement_id: 'prey',
        troop_codes: [ TroopCode.LEGIONNAIRE ],
      })

      expect(estimate).toMatchObject({
        intercept_error: 'too_slow',
        interception: null,
        duration: 0,
      })
    })

    it('refuses a target of the same faction or a missing one', async () => {
      await expect(query.run({
        player_id: 'me',
        origin: {
          x: 20,
          y: 16,
        },
        action: MovementAction.INTERCEPT,
        troop_codes: [ TroopCode.LEGIONNAIRE ],
      })).rejects.toThrow(InterceptError.TARGET_NOT_FOUND)

      world.addPlayer('friend')
      world.addMovement({
        id: 'friendly',
        player_id: 'friend',
        action: MovementAction.ATTACK,
        cells: straightPath({
          x: 2,
          y: 20,
        }, {
          x: 30,
          y: 20,
        }),
        started_at: T0,
        arrive_at: T0 + 28 * HOUR,
        troops: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 1,
          },
        ],
        combat_strategy: CombatStrategy.BALANCED,
      })
      await expect(query.run({
        player_id: 'me',
        origin: {
          x: 20,
          y: 16,
        },
        action: MovementAction.INTERCEPT,
        target_movement_id: 'friendly',
        troop_codes: [ TroopCode.LEGIONNAIRE ],
      })).rejects.toThrow()
    })
  })
})
