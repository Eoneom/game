import { Factory } from '#adapter/factory'
import * as evaluate from '#app/command/objective/evaluate'
import { registerObjectiveListeners } from '#app/command/objective/listener'
import { AppEventBus } from '#app/event-bus'
import { AppLogger } from '#app/port/logger'
import { AppEvent } from '#core/events'

const flush = () => new Promise(resolve => setTimeout(resolve, 0))

describe('objective evaluation triggers (slice 052)', () => {
  let bus: AppEventBus
  let run: ReturnType<typeof vi.spyOn>
  let error: ReturnType<typeof vi.fn>

  beforeEach(() => {
    error = vi.fn()
    const logger = {
      info: vi.fn(),
      warn: vi.fn(),
      error,
      debug: vi.fn(),
    } as unknown as AppLogger
    vi.spyOn(Factory, 'getLogger').mockReturnValue(logger)
    bus = new AppEventBus({ logger })
    run = vi.spyOn(evaluate, 'evaluatePlayerObjectives').mockResolvedValue()
    registerObjectiveListeners(bus)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('evaluates with the deltas of objective:progressed, after the emitter\'s commit', async () => {
    await Factory.runInTransaction(async () => {
      bus.emit(AppEvent.ObjectiveProgressed, {
        player_id: 'p1',
        deltas: [
          {
            counter: 'buildings_finished',
            delta: 1,
          },
        ],
      })
      expect(run).not.toHaveBeenCalled()
    })
    expect(run).toHaveBeenCalledWith(expect.objectContaining({
      player_id: 'p1',
      deltas: [
        {
          counter: 'buildings_finished',
          delta: 1,
        },
      ],
    }))
  })

  it('re-evaluates on alliance membership changes and never throws back', async () => {
    run.mockRejectedValue(new Error('boom'))
    bus.emit(AppEvent.AllianceJoined, {
      player_id: 'p1',
      alliance_id: 'a1',
    })
    bus.emit(AppEvent.AllianceLeft, {
      player_id: 'p2',
      alliance_id: 'a1',
      reason: 'kick',
    })
    await flush()
    expect(error).toHaveBeenCalledTimes(2)
    expect(run.mock.calls.map(([ params ]) => (params as { player_id: string }).player_id)).toEqual([
      'p1',
      'p2',
    ])
  })
})
