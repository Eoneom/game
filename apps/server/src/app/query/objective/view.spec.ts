import { toObjectiveView } from '#app/query/objective/view'
import { PlayerObjective } from '#core/objective/type'

const row = (overrides: Partial<PlayerObjective>): PlayerObjective => ({
  id: 'o1',
  player_id: 'p1',
  kind: 'guide',
  code: 'guide_storage',
  period_key: null,
  baseline: 0,
  target: 2,
  status: 'active',
  reward: { plastic: 400 },
  world_event_id: null,
  rerolled: false,
  backfilled: false,
  assigned_at: 1000,
  completed_at: null,
  claimed_at: null,
  expires_at: null,
  ...overrides,
})

const values = {
  counters: {},
  metrics: { 'building_level:plastic_warehouse': 1 },
}

describe('objective view targets (slice 078)', () => {
  it('sends the targets of an active Guide step, reached from the loaded metrics', () => {
    expect(toObjectiveView(row({}), values).targets).toEqual([
      {
        kind: 'building',
        code: 'plastic_warehouse',
        level: 1,
        reached: true,
      },
      {
        kind: 'building',
        code: 'mushroom_warehouse',
        level: 1,
        reached: false,
      },
    ])
    expect(toObjectiveView(row({
      code: 'guide_architecture_2',
      target: 2,
    }), {
      counters: {},
      metrics: { 'technology_level:architecture': 1 },
    }).targets).toEqual([
      {
        kind: 'technology',
        code: 'architecture',
        level: 2,
        reached: false,
      },
    ])
  })

  it('marks every target reached once completed or claimed, none once skipped or expired', () => {
    const empty = {
      counters: {},
      metrics: {},
    }
    for (const status of [ 'completed', 'claimed' ] as const) {
      expect(toObjectiveView(row({ status }), empty).targets.map(target => target.reached)).toEqual([ true, true ])
    }
    for (const status of [ 'skipped', 'expired' ] as const) {
      expect(toObjectiveView(row({ status }), values).targets.map(target => target.reached)).toEqual([ false, false ])
    }
  })

  it('sends no targets for steps on troop roles, tasks, story quests and rewards', () => {
    expect(toObjectiveView(row({ code: 'guide_scouts' }), values).targets).toEqual([])
    expect(toObjectiveView(row({
      kind: 'daily',
      code: 'task_build',
      period_key: 'd:2026-12-09',
    }), values).targets).toEqual([])
    expect(toObjectiveView(row({
      kind: 'story',
      code: 'chain_mother_compass_01',
      target: 1,
    }), values).targets).toEqual([])
    expect(toObjectiveView(row({
      kind: 'reward',
      code: 'some_event',
    }), values).targets).toEqual([])
  })
})
