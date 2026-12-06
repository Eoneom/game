import assert from 'assert'
import {
  runSystemPlayerTick,
  tickSystemPlayers,
} from './tick'
import * as aiState from '#app/query/player/system/ai-state'
import * as execute from '#command/player/system/execute'
import * as observabilityEmit from '#command/player/system/emit-observability'
import * as statsEmit from '#command/player/system/emit-stats'
import * as statsQuery from '#app/query/admin/system-player-stats'
import {
  testAiCity,
  testAiState,
} from '#app/test-support/ai-state'
import { Factory } from '#app/factory'
import type { JobQueue } from '#app/port/job-queue'
import type { Repository } from '#app/port/repository/generic'
import { BuildingCode } from '#core/building/constant/code'
import { FactionCode } from '#core/faction/constant/code'
import { PlayerEntity } from '#core/player/entity'
import type { SystemPlayerMemory } from '#core/player/system/memory'
import * as time from '#shared/time'

const ranking = {
  scores: new Map<string, number>(),
  created_at: new Map<string, number | null>(),
  top: null,
}

describe('AI tick (slice 058)', () => {
  const player = PlayerEntity.create({
    id: 'alpha',
    name: 'Alpha',
    faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
    system_controlled: true,
  })
  let saved: SystemPlayerMemory[]
  let scheduleSystemPlayerTick: ReturnType<typeof vi.fn>

  beforeEach(() => {
    saved = []
    scheduleSystemPlayerTick = vi.fn().mockResolvedValue('job')
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      player: { listSystemControlled: vi.fn().mockResolvedValue([ player ]) },
      system_player_memory: {
        upsert: vi.fn(async (_player_id: string, memory: SystemPlayerMemory) => {
          saved.push(memory)
        }),
      },
    } as unknown as Repository)
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({ scheduleSystemPlayerTick } as unknown as JobQueue)
    vi.spyOn(Factory, 'getTickLogger').mockReturnValue({
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    } as never)
    vi.spyOn(time, 'now').mockReturnValue(1_000_000_000)
    vi.spyOn(aiState, 'loadHumanRanking').mockResolvedValue(ranking)
    vi.spyOn(statsQuery, 'collectSystemPlayerStatsSnapshot').mockResolvedValue({} as never)
    vi.spyOn(statsEmit, 'emitSystemPlayerStatsUpdated').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('runs the planned steps, records refusals as skipped and keeps goals and decisions in memory', async () => {
    // A capital with cloning factory 2: the founder chain wants cloning factory 3, the economy a producer.
    vi.spyOn(aiState, 'collectAiState').mockResolvedValue(testAiState())
    const run = vi.spyOn(execute, 'executeSystemStep')
      .mockRejectedValueOnce(new Error('city:not-enough-resources'))
      .mockResolvedValue({ ok: true })

    const result = await runSystemPlayerTick({
      player_id: player.id,
      ranking,
      tick_interval_ms: 60_000,
      max_actions: 3,
    })

    assert.ok(run.mock.calls.length >= 2)
    assert.strictEqual(result.attempts[0].result, 'skipped')
    assert.strictEqual(result.attempts[0].reason, 'city:not-enough-resources')
    assert.ok(result.committed_actions.length > 0 && result.committed_actions.length <= 3)
    assert.ok(result.committed_actions.every(action => typeof action.goal === 'string'))
    assert.ok(saved.length > 0)
    assert.ok(saved[0].goals.length > 0)
    assert.ok(saved[0].decisions.some(decision => decision.reason === 'city:not-enough-resources'))
  })

  it('stops replanning once a round commits nothing', async () => {
    vi.spyOn(aiState, 'collectAiState').mockResolvedValue(testAiState({
      cities: [
        testAiCity({
          levels: { [BuildingCode.CLONING_FACTORY]: 2 },
          building_slots: 0,
          building_queue_slots: 0,
          recruit_slots: 0,
        }) 
      ] 
    }))
    const run = vi.spyOn(execute, 'executeSystemStep').mockRejectedValue(new Error('building:queue-full'))

    const result = await runSystemPlayerTick({
      player_id: player.id,
      ranking,
      tick_interval_ms: 60_000,
    })

    assert.strictEqual(result.committed_actions.length, 0)
    assert.strictEqual(saved.length, 1)
    assert.strictEqual(vi.mocked(aiState.collectAiState).mock.calls.length, 1)
    void run
  })

  it('reports an unexpected error as a tick error and still schedules the next tick', async () => {
    vi.spyOn(aiState, 'collectAiState').mockResolvedValue(testAiState())
    vi.spyOn(execute, 'executeSystemStep').mockRejectedValue(new TypeError('boom'))
    const emit = vi.spyOn(observabilityEmit, 'emitSystemPlayerTickObservability').mockImplementation(() => undefined)

    await tickSystemPlayers({ tick_index: 7 })

    assert.strictEqual(emit.mock.calls[0][0].outcome, 'error')
    assert.strictEqual(scheduleSystemPlayerTick.mock.calls.length, 1)
    assert.strictEqual(scheduleSystemPlayerTick.mock.calls[0][0].tick_index, 8)
  })

  it('emits the committed actions with their goal', async () => {
    vi.spyOn(aiState, 'collectAiState').mockResolvedValue(testAiState())
    vi.spyOn(execute, 'executeSystemStep').mockResolvedValue({})
    const emit = vi.spyOn(observabilityEmit, 'emitSystemPlayerTickObservability').mockImplementation(() => undefined)

    await tickSystemPlayers({ tick_index: 0 })

    const event = emit.mock.calls[0][0]
    assert.ok(event.outcome === 'success' || event.outcome === 'partial')
    assert.ok(event.committed_actions?.every(action => action.goal))
  })
})
