import { BuildingCode } from '#core/building/constant/code'
import { TASK_POOL } from '#core/objective/constant/task'
import {
  drawTasks,
  eligibleTasks,
  taskReward
} from '#core/objective/task'

describe('task draw and rewards (slice 052)', () => {
  it('is deterministic for a player, a period and a reroll index', () => {
    const draw = (reroll_index: number, period_key = 'd:2026-11-27') => drawTasks({
      player_id: 'p1',
      period_key,
      reroll_index,
      candidates: TASK_POOL,
    }).map(task => task.code)
    expect(draw(0)).toEqual(draw(0))
    expect(draw(0)).toHaveLength(3)
    expect(new Set(draw(0)).size).toBe(3)
    expect([
      draw(1),
      draw(0, 'd:2026-11-28'),
    ]).not.toEqual([
      draw(0),
      draw(0),
    ])
  })

  it('draws fewer tasks when fewer are eligible', () => {
    expect(drawTasks({
      player_id: 'p1',
      period_key: 'd:2026-11-27',
      reroll_index: 0,
      candidates: TASK_POOL.slice(0, 2),
    })).toHaveLength(2)
  })

  it('keeps only eligible tasks of shipped features', () => {
    expect(eligibleTasks({
      counters: {},
      metrics: {},
    }).map(task => task.code)).toEqual([ 'task_build' ])
    const codes = eligibleTasks({
      counters: {},
      metrics: {
        [`building_level:${BuildingCode.RESEARCH_LAB}`]: 1,
        'troops_owned:scout': 1,
        'troops_owned:carrier': 1,
        'troops_owned:combat': 10,
        in_alliance: 1,
      },
    }).map(task => task.code)
    expect(codes).toEqual([
      'task_build',
      'task_research',
      'task_explore',
      'task_transport',
      'task_raid',
      'task_loot',
      'task_solidarity',
      'task_salvage',
    ])
    // Slice 049 has not shipped: no « Fouilles ».
    expect(codes).not.toContain('task_sites')
  })

  it('pays 30 min / 4 h of production with minimums', () => {
    const hourly = {
      plastic: 600,
      mushroom: 3000,
      plasma: 20,
      water: 0,
    }
    expect(taskReward({
      hourly,
      kind: 'daily',
    })).toEqual({
      plastic: 500,
      mushroom: 1500,
      plasma: 10,
    })
    expect(taskReward({
      hourly,
      kind: 'weekly',
    })).toEqual({
      plastic: 2400,
      mushroom: 12000,
      plasma: 80,
    })
  })
})
