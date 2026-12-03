import { createBattleReports } from '#app/command/communication/report/create-battle'
import {
  runFieldEncounter,
  scheduleEncountersFor,
} from '#app/command/troop/encounter'
import {
  FieldWorld,
  straightPath,
} from '#app/test-support/field-world'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { AppEvent } from '#core/events'
import { FactionCode } from '#core/faction/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { FIELD_BATTLE_DELAY_MS } from '#core/troop/post/constant'
import { scaleGameDurationMs } from '#shared/game-time-scale'

vi.mock('#app/command/combat/apply-battle-outcomes', () => ({
  creditMilitaryValue: vi.fn(async () => undefined),
  recordBattleStats: vi.fn(async () => []),
  notifyBattleObjectives: vi.fn(async () => undefined),
}))

vi.mock('#app/command/communication/report/create-battle', () => ({
  createBattleReports: vi.fn(async () => ({
    attacker_report_id: 'report-attacker',
    defender_report_id: 'report-defender',
  })),
}))

vi.mock('#app/command/wreckage/battle', async (importOriginal) => {
  const actual = await importOriginal<typeof import('#app/command/wreckage/battle')>()
  return {
    ...actual,
    settleBattleWreckage: vi.fn(async () => ({
      hauled: {
        plastic: 0,
        mushroom: 0,
        plasma: 0,
      },
    })),
  }
})

const T0 = 1_000_000
const FROM = {
  x: 2,
  y: 10,
}
const TO = {
  x: 12,
  y: 10,
}
const POST_CELL = {
  x: 7,
  y: 10,
}
/** The open ground times the 10 steps evenly: one per second. */
const ENTRY_AT = T0 + 5_000
const CARGO = {
  plastic: 40,
  mushroom: 0,
  plasma: 0,
  water: 10,
}

describe('field encounters (slice 068 §7, §8)', () => {
  let world: FieldWorld

  const convoy = ({
    troops = [
      {
        code: TroopCode.LIGHT_TRANSPORTER,
        count: 2,
      },
    ],
    action = MovementAction.TRANSPORT,
  }: {
    troops?: { code: TroopCode, count: number }[]
    action?: MovementAction
  } = {}) => world.addMovement({
    id: 'm1',
    player_id: 'me',
    action,
    cells: straightPath(FROM, TO),
    started_at: T0,
    arrive_at: T0 + 10_000,
    troops,
    resources: CARGO,
  })

  const ambush = ({
    player_id = 'enemy',
    count = 30,
    stance = 'ambush',
    intercept_movement_id = null,
  }: {
    player_id?: string
    count?: number
    stance?: 'ambush' | 'intercept' | 'hold'
    intercept_movement_id?: string | null
  } = {}) => world.addPost({
    id: 'post',
    player_id,
    coordinates: POST_CELL,
    troops: [
      {
        code: TroopCode.LEGIONNAIRE,
        count,
      },
    ],
    at: T0 - 10_000,
    stance,
    combat_strategy: CombatStrategy.BALANCED,
    intercept_movement_id,
  })

  beforeEach(() => {
    vi.useFakeTimers({ toFake: [ 'Date' ] })
    vi.setSystemTime(ENTRY_AT)
    world = new FieldWorld().install()
    world.addPlayer('me')
    world.addPlayer('enemy', { faction_code: FactionCode.THE_ASH_LITURGY })
    world.addPlayer('friend')
    vi.mocked(createBattleReports).mockClear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  describe('scheduling (§7.2 step 1)', () => {
    it('schedules a job at the entry time of a hostile ambush ahead, never for a same-faction post', async () => {
      const movement = convoy()
      ambush()
      world.addPost({
        id: 'friendly',
        player_id: 'friend',
        coordinates: {
          x: 9,
          y: 10,
        },
        troops: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 5,
          },
        ],
        at: T0,
        stance: 'ambush',
      })

      const scheduled = await scheduleEncountersFor({
        movement,
        at: T0,
      })

      expect(scheduled).toBe(1)
      expect(world.jobsNamed('field.encounter')).toEqual([
        {
          movement_id: 'm1',
          x: 7,
          y: 10,
          execute_at: ENTRY_AT,
        },
      ])
    })

    it('ignores an ambush the movement has already passed', async () => {
      const movement = convoy()
      ambush()

      expect(await scheduleEncountersFor({
        movement,
        at: T0 + 6_000,
      })).toBe(0)
    })
  })

  describe('an ambush beats a convoy', () => {
    it('wipes the movement, keeps the ambush stance and records a movement battle', async () => {
      convoy()
      ambush()

      await runFieldEncounter({
        movement_id: 'm1',
        cell: POST_CELL,
        at: ENTRY_AT,
      })

      expect(world.battles).toHaveLength(1)
      expect(world.battles[0]).toMatchObject({
        movement_id: 'm1',
        attacker_player_id: 'enemy',
        defender_player_id: 'me',
        target_kind: BattleTargetKind.MOVEMENT,
        context: 'ambush',
        post_id: 'post',
        status: 'finished',
      })
      expect(world.movements.has('m1')).toBe(false)
      expect(world.posts.get('post')?.stance).toBe('ambush')
      expect(world.jobsNamed('troop.movement.finish:cancel')).toEqual([ { movement_id: 'm1' } ])
      expect(vi.mocked(createBattleReports).mock.calls[0][0]).toMatchObject({
        movement: { destination: POST_CELL },
        encounter: {
          movement_action: MovementAction.TRANSPORT,
          movement_continued: false,
          delay_ms: 0,
        },
      })
      expect(world.eventsNamed(AppEvent.TroopMovementUpdated)).toContainEqual({
        player_id: 'me',
        movement_id: 'm1',
        event: 'removed',
      })
    })

    it('fights once per movement and post: a second job does nothing', async () => {
      convoy({
        troops: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 200,
          },
        ],
      })
      ambush({ count: 1 })

      await runFieldEncounter({
        movement_id: 'm1',
        cell: POST_CELL,
        at: ENTRY_AT,
      })
      world.addTroops('enemy', POST_CELL, TroopCode.LEGIONNAIRE, 1)
      ambush({ count: 1 })
      await runFieldEncounter({
        movement_id: 'm1',
        cell: POST_CELL,
        at: ENTRY_AT + 10,
      })

      expect(world.battles).toHaveLength(1)
    })

    it('leaves a same-faction movement alone', async () => {
      convoy()
      ambush({ player_id: 'friend' })

      await runFieldEncounter({
        movement_id: 'm1',
        cell: POST_CELL,
        at: ENTRY_AT,
      })

      expect(world.battles).toHaveLength(0)
      expect(world.movements.has('m1')).toBe(true)
    })
  })

  describe('a movement that wins', () => {
    it('closes the beaten post and continues after the battle delay, its arrival moved back', async () => {
      convoy({
        troops: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 200,
          },
        ],
      })
      ambush({ count: 1 })

      await runFieldEncounter({
        movement_id: 'm1',
        cell: POST_CELL,
        at: ENTRY_AT,
      })

      const delay = scaleGameDurationMs(FIELD_BATTLE_DELAY_MS)
      const movement = world.movements.get('m1')!
      expect(world.posts.has('post')).toBe(false)
      expect(movement.legStartedAt()).toBe(ENTRY_AT + delay)
      expect(world.jobsNamed('troop.movement.finish')).toContainEqual(expect.objectContaining({
        movement_id: 'm1',
        execute_at: ENTRY_AT + delay + 5_000,
      }))
      expect(world.eventsNamed(AppEvent.TroopMovementUpdated)).toContainEqual({
        player_id: 'me',
        movement_id: 'm1',
        event: 'delayed',
      })
    })
  })

  describe('timing', () => {
    it('follows a movement that reaches the cell later than planned', async () => {
      convoy()
      ambush()

      await runFieldEncounter({
        movement_id: 'm1',
        cell: POST_CELL,
        at: ENTRY_AT - 2_000,
      })

      expect(world.battles).toHaveLength(0)
      expect(world.jobsNamed('field.encounter')).toEqual([
        {
          movement_id: 'm1',
          x: 7,
          y: 10,
          execute_at: ENTRY_AT,
        },
      ])
    })
  })

  describe('interceptions', () => {
    it('an interception post waiting on the cell fights as « interception » and stands as a halt after a win', async () => {
      convoy()
      ambush({
        player_id: 'enemy',
        stance: 'intercept',
        intercept_movement_id: 'm1',
      })

      await runFieldEncounter({
        movement_id: 'm1',
        cell: POST_CELL,
        at: ENTRY_AT,
      })

      expect(world.battles[0]).toMatchObject({ context: 'interception' })
      expect(world.posts.get('post')).toMatchObject({
        stance: 'hold',
        intercept_movement_id: null,
      })
    })

    it('fails the interceptors still on their way with « Trop tard » when the target enters the cell', async () => {
      convoy()
      world.addMovement({
        id: 'hunter',
        player_id: 'enemy',
        action: MovementAction.INTERCEPT,
        cells: straightPath({
          x: 7,
          y: 16,
        }, POST_CELL),
        started_at: T0,
        arrive_at: T0 + 60_000,
        troops: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 5,
          },
        ],
        combat_strategy: CombatStrategy.BALANCED,
        target_movement_id: 'm1',
      })

      await runFieldEncounter({
        movement_id: 'm1',
        cell: POST_CELL,
        at: ENTRY_AT,
      })

      expect(world.battles).toHaveLength(0)
      expect(world.movements.get('hunter')?.target_movement_id).toBeNull()
      expect(world.interception_reports.map(entry => entry.metadata)).toEqual([
        expect.objectContaining({ outcome: 'too_late' }),
      ])
    })
  })
})
