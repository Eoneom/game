import {
  claimAllObjectives,
  claimObjective
} from '#app/command/objective/claim'
import { evaluatePlayerObjectives } from '#app/command/objective/evaluate'
import { rerollTask } from '#app/command/objective/reroll'
import {
  CITY_ID,
  ObjectiveWorld,
  OTHER_CITY_ID,
  PLAYER_ID
} from '#app/test-support/objective-world'
import { BuildingCode } from '#core/building/constant/code'
import { CityError } from '#core/city/error'
import { ObjectiveError } from '#core/objective/error'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'

const AT = Date.UTC(2026, 10, 27, 10, 0)
const DAY_END = Date.UTC(2026, 10, 28, 3, 0)
const FOURTEEN_DAYS = 14 * 24 * 60 * 60 * 1000

describe('objective claims (slice 052)', () => {
  let world: ObjectiveWorld

  beforeEach(() => {
    world = new ObjectiveWorld().install()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const completedTask = (kind: 'daily' | 'weekly' = 'daily', code = 'task_build') => world.insertObjective({
    kind,
    code,
    status: 'completed',
    period_key: kind === 'daily' ? 'd:2026-11-27' : 'w:2026-W48',
    target: 3,
    reward: {
      plastic: 1000,
      mushroom: 500,
    },
    expires_at: DAY_END,
  })

  it('credits the chosen city without warehouse cap and counts the task claim', async () => {
    const task = completedTask()
    const {
      objective, credited 
    } = await claimObjective({
      player_id: PLAYER_ID,
      objective_id: task.id,
      city_id: CITY_ID,
      at: AT,
    })
    expect(objective.status).toBe('claimed')
    expect(credited).toEqual({
      plastic: 1000,
      mushroom: 500,
      plasma: 0,
      water: 0,
    })
    // `refund`: added on top of the stock whatever the warehouses hold.
    expect(world.stock.plastic).toBe(1100)
    expect(world.recorder.count).toHaveBeenCalledWith({
      player_id: PLAYER_ID,
      counter: 'daily_tasks_claimed',
    })
  })

  it('refuses a city of another player, an unknown objective and a second claim', async () => {
    const task = completedTask()
    await expect(claimObjective({
      player_id: PLAYER_ID,
      objective_id: task.id,
      city_id: OTHER_CITY_ID,
      at: AT,
    })).rejects.toThrow(CityError.NOT_OWNER)
    await expect(claimObjective({
      player_id: PLAYER_ID,
      objective_id: 'not-an-id',
      city_id: CITY_ID,
      at: AT,
    })).rejects.toThrow(ObjectiveError.NOT_FOUND)

    await claimObjective({
      player_id: PLAYER_ID,
      objective_id: task.id,
      city_id: CITY_ID,
      at: AT,
    })
    await expect(claimObjective({
      player_id: PLAYER_ID,
      objective_id: task.id,
      city_id: CITY_ID,
      at: AT,
    })).rejects.toThrow(ObjectiveError.NOT_CLAIMABLE)
    expect(world.stock.plastic).toBe(1100)
  })

  it('refuses another player\'s objective and an active one', async () => {
    const foreign = world.insertObjective({
      kind: 'daily',
      code: 'task_build',
      status: 'completed',
      player_id: '22222222-2222-4222-8222-222222222222',
    })
    await expect(claimObjective({
      player_id: PLAYER_ID,
      objective_id: foreign.id,
      city_id: CITY_ID,
      at: AT,
    })).rejects.toThrow(ObjectiveError.NOT_FOUND)
    const active = world.insertObjective({
      kind: 'guide',
      code: 'guide_lab',
      status: 'active',
    })
    await expect(claimObjective({
      player_id: PLAYER_ID,
      objective_id: active.id,
      city_id: CITY_ID,
      at: AT,
    })).rejects.toThrow(ObjectiveError.NOT_CLAIMABLE)
  })

  it('claims every completed task and event reward at once, never Guide steps', async () => {
    completedTask('daily')
    completedTask('weekly')
    world.insertObjective({
      kind: 'reward',
      code: 'event_storm',
      status: 'completed',
      reward: { water: 40 },
      expires_at: AT + FOURTEEN_DAYS,
    })
    const guide = world.insertObjective({
      kind: 'guide',
      code: 'guide_recycling',
      status: 'completed',
      reward: { plastic: 300 },
    })
    const result = await claimAllObjectives({
      player_id: PLAYER_ID,
      city_id: CITY_ID,
      at: AT,
    })
    expect(result).toEqual({
      claimed: 3,
      credited: {
        plastic: 2000,
        mushroom: 1000,
        plasma: 0,
        water: 40,
      },
    })
    expect(world.objectives.find(row => row.id === guide.id)?.status).toBe('completed')
  })

  it('expires world event rewards after 14 days', async () => {
    const reward = world.insertObjective({
      kind: 'reward',
      code: 'event_storm',
      status: 'completed',
      reward: { water: 40 },
      expires_at: AT + FOURTEEN_DAYS,
    })
    await evaluatePlayerObjectives({
      player_id: PLAYER_ID,
      at: AT + FOURTEEN_DAYS,
    })
    expect(world.objectives.find(row => row.id === reward.id)?.status).toBe('expired')
    await expect(claimObjective({
      player_id: PLAYER_ID,
      objective_id: reward.id,
      city_id: CITY_ID,
      at: AT + FOURTEEN_DAYS,
    })).rejects.toThrow(ObjectiveError.NOT_CLAIMABLE)
  })

  describe('reroll', () => {
    beforeEach(() => {
      world.building_levels[BuildingCode.RESEARCH_LAB] = 1
      world.building_levels[BuildingCode.CLONING_FACTORY] = 1
      world.building_levels[BuildingCode.TRADING_POST] = 1
      world.technology_levels[TechnologyCode.ESPIONAGE] = 1
      world.troops[TroopCode.EXPLORER] = 2
    })

    it('replaces one active daily task once per day with a task not shown today', async () => {
      await evaluatePlayerObjectives({
        player_id: PLAYER_ID,
        at: AT,
      })
      const shown = world.rows({ kind: 'daily' })
      expect(shown).toHaveLength(3)

      const {
        removed_id, task 
      } = await rerollTask({
        player_id: PLAYER_ID,
        objective_id: shown[0].id,
        at: AT,
      })
      expect(removed_id).toBe(shown[0].id)
      expect(shown.map(row => row.code)).not.toContain(task.code)
      expect(world.rows({ kind: 'daily' })).toHaveLength(3)

      const other = world.rows({ kind: 'daily' }).find(row => !row.rerolled)!
      await expect(rerollTask({
        player_id: PLAYER_ID,
        objective_id: other.id,
        at: AT,
      })).rejects.toThrow(ObjectiveError.REROLL_USED)
    })

    it('never rerolls a weekly or a completed task', async () => {
      await evaluatePlayerObjectives({
        player_id: PLAYER_ID,
        at: AT,
      })
      const weekly = world.rows({ kind: 'weekly' })[0]
      await expect(rerollTask({
        player_id: PLAYER_ID,
        objective_id: weekly.id,
        at: AT,
      })).rejects.toThrow(ObjectiveError.NOT_REROLLABLE)
      const done = completedTask('daily', 'task_spy')
      await expect(rerollTask({
        player_id: PLAYER_ID,
        objective_id: done.id,
        at: AT,
      })).rejects.toThrow(ObjectiveError.NOT_REROLLABLE)
    })
  })
})
