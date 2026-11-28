import { Factory } from '#adapter/factory'
import { TransactionalObjectiveRecorder } from '#adapter/objective/recorder'
import { AppEventBus } from '#app/event-bus'
import { Repository } from '#app/port/repository/generic'
import { AppEvent } from '#core/events'
import { FactionCode } from '#core/faction/constant/code'
import { PlayerEntity } from '#core/player/entity'

const HUMAN = 'human-1'
const OTHER = 'human-2'
const SYSTEM = 'system-1'

describe('TransactionalObjectiveRecorder (slice 052)', () => {
  let add: ReturnType<typeof vi.fn>
  let get: ReturnType<typeof vi.fn>
  let emit: ReturnType<typeof vi.fn>
  let recorder: TransactionalObjectiveRecorder

  beforeEach(() => {
    add = vi.fn(async () => undefined)
    get = vi.fn(async (id: string) => PlayerEntity.create({
      id,
      name: id,
      faction_code: FactionCode.THE_CONFEDERATION,
      system_controlled: id === SYSTEM,
    }))
    emit = vi.fn()
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      player_counter: { add },
      player: { get },
    } as unknown as Repository)
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit } as unknown as AppEventBus)
    recorder = new TransactionalObjectiveRecorder()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('counts inside the transaction and emits one grouped event per player after the commit', async () => {
    await Factory.runInTransaction(async () => {
      await recorder.count({
        player_id: HUMAN,
        counter: 'buildings_finished',
      })
      await recorder.count({
        player_id: HUMAN,
        counter: 'buildings_finished',
        delta: 2,
      })
      await recorder.notify({
        player_id: HUMAN,
        deltas: [
          {
            counter: 'attacks_won',
            delta: 1,
          },
        ],
      })
      await recorder.count({
        player_id: OTHER,
        counter: 'trades_filled',
      })
      expect(add).toHaveBeenCalledTimes(3)
      expect(emit).not.toHaveBeenCalled()
    })

    expect(emit.mock.calls).toEqual([
      [
        AppEvent.ObjectiveProgressed,
        {
          player_id: HUMAN,
          deltas: [
            {
              counter: 'buildings_finished',
              delta: 3,
            },
            {
              counter: 'attacks_won',
              delta: 1,
            },
          ],
        },
      ],
      [
        AppEvent.ObjectiveProgressed,
        {
          player_id: OTHER,
          deltas: [
            {
              counter: 'trades_filled',
              delta: 1,
            },
          ],
        },
      ],
    ])
  })

  it('emits nothing when the transaction rolls back', async () => {
    await expect(Factory.runInTransaction(async () => {
      await recorder.count({
        player_id: HUMAN,
        counter: 'research_finished',
      })
      throw new Error('boom')
    })).rejects.toThrow('boom')
    expect(emit).not.toHaveBeenCalled()
  })

  it('skips system players with one lookup per player, and non-positive deltas', async () => {
    await Factory.runInTransaction(async () => {
      await recorder.count({
        player_id: SYSTEM,
        counter: 'buildings_finished',
      })
      await recorder.count({
        player_id: SYSTEM,
        counter: 'buildings_finished',
      })
      await recorder.count({
        player_id: HUMAN,
        counter: 'troops_recruited',
        delta: 0,
      })
    })
    expect(add).not.toHaveBeenCalled()
    expect(get.mock.calls.filter(([ id ]) => id === SYSTEM)).toHaveLength(1)
    expect(emit).not.toHaveBeenCalled()
  })

  it('still asks for an evaluation on an empty notification (story quest start)', async () => {
    await Factory.runInTransaction(async () => {
      await recorder.notify({
        player_id: HUMAN,
        deltas: [],
      })
    })
    expect(emit).toHaveBeenCalledWith(AppEvent.ObjectiveProgressed, {
      player_id: HUMAN,
      deltas: [],
    })
  })
})
