import { activateRelicPower } from '#app/command/relic/activate'
import {
  cancelRelicRebuild,
  startRelicRebuild,
} from '#app/command/relic/rebuild'
import {
  cancelRelicStudy,
  startRelicStudy,
} from '#app/command/relic/study'
import { transferRelic } from '#app/command/relic/transfer'
import {
  getRelicCopyView,
  getRelicOverview,
} from '#app/query/relic/overview'
import { RelicError } from '#core/relic/error'
import {
  HANDLER_PLAYER_ID,
  SOME_ID,
  callHandler,
  errorMessage,
} from '#web/test-support/handler'
import {
  relicActivateHandler,
  relicCancelRebuildHandler,
  relicCancelStudyHandler,
  relicOverviewHandler,
  relicRebuildHandler,
  relicStudyHandler,
  relicTransferHandler,
} from './index'

vi.mock('#app/command/relic/activate')
vi.mock('#app/command/relic/rebuild')
vi.mock('#app/command/relic/study')
vi.mock('#app/command/relic/transfer')
vi.mock('#app/query/relic/overview')

const COPY_VIEW = { id: SOME_ID }

describe('relic handlers (slice 050)', () => {
  beforeEach(() => {
    vi.mocked(getRelicCopyView).mockResolvedValue(COPY_VIEW as never)
  })

  afterEach(() => {
    vi.resetAllMocks()
  })

  it('answers the overview of the signed-in player', async () => {
    vi.mocked(getRelicOverview).mockResolvedValue({ copies: [] } as never)
    const call = await callHandler(relicOverviewHandler)
    expect(getRelicOverview).toHaveBeenCalledWith(expect.objectContaining({ player_id: HANDLER_PLAYER_ID }))
    expect(call.body).toEqual({
      status: 'ok',
      data: { copies: [] },
    })
  })

  it('passes a missing player context to the error middleware', async () => {
    const call = await callHandler(relicOverviewHandler, {}, {})
    expect(call.error).toBeInstanceOf(Error)
    expect(getRelicOverview).not.toHaveBeenCalled()
  })

  it('rebuild rejects a malformed city and an unknown relic, then answers the new copy', async () => {
    expect(errorMessage(await callHandler(relicRebuildHandler, {
      body: {
        city_id: 'nope',
        relic_code: 'mother_compass',
      },
    }))).toBe(RelicError.NOT_FOUND)
    expect(errorMessage(await callHandler(relicRebuildHandler, {
      body: {
        city_id: SOME_ID,
        relic_code: 'golden_spoon',
      },
    }))).toBe(RelicError.UNKNOWN_RELIC)
    expect(errorMessage(await callHandler(relicRebuildHandler))).toBe(RelicError.NOT_FOUND)
    expect(startRelicRebuild).not.toHaveBeenCalled()

    vi.mocked(startRelicRebuild).mockResolvedValue({ id: 'copy-9' } as never)
    const call = await callHandler(relicRebuildHandler, {
      body: {
        city_id: SOME_ID,
        relic_code: 'mother_compass',
      },
    })
    expect(startRelicRebuild).toHaveBeenCalledWith(expect.objectContaining({
      player_id: HANDLER_PLAYER_ID,
      city_id: SOME_ID,
      relic_code: 'mother_compass',
    }))
    expect(getRelicCopyView).toHaveBeenCalledWith(expect.objectContaining({ copy_id: 'copy-9' }))
    expect(call.body).toEqual({
      status: 'ok',
      data: COPY_VIEW,
    })
  })

  it('cancels a rebuild by city id and refuses a malformed one', async () => {
    expect(errorMessage(await callHandler(relicCancelRebuildHandler, { params: { city_id: 'x' } }))).toBe(RelicError.NO_REBUILD)
    const call = await callHandler(relicCancelRebuildHandler, { params: { city_id: SOME_ID } })
    expect(cancelRelicRebuild).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      city_id: SOME_ID,
    })
    expect(call.body).toEqual({
      status: 'ok',
      data: null,
    })
  })

  it('activate checks the copy and the power, then answers the copy and the outcome', async () => {
    expect(errorMessage(await callHandler(relicActivateHandler, { params: { copy_id: 'bad' } }))).toBe(RelicError.NOT_FOUND)
    expect(errorMessage(await callHandler(relicActivateHandler, {
      params: { copy_id: SOME_ID },
      body: { power_id: 7 },
    }))).toBe(RelicError.POWER_NOT_ACTIVE)

    vi.mocked(activateRelicPower).mockResolvedValue({
      power_id: 'p1',
      revealed: true,
      ends_at: 99,
      summary: {
        revealed_cells: 12,
        revealed_center: {
          x: 3,
          y: 4,
        },
        revealed_radius: 2,
        sites_spawned: 1,
        copies_awakened: 0,
        resources: null,
        troops_lost: 0,
      },
    } as never)
    const call = await callHandler(relicActivateHandler, {
      params: { copy_id: SOME_ID },
      body: {
        power_id: 'p1',
        target: {
          x: '3',
          y: 4,
        },
      },
    })
    expect(activateRelicPower).toHaveBeenCalledWith(expect.objectContaining({
      copy_id: SOME_ID,
      power_id: 'p1',
      target: {
        x: 3,
        y: 4,
      },
    }))
    expect(call.body).toEqual({
      status: 'ok',
      data: {
        copy: COPY_VIEW,
        outcome: {
          power_id: 'p1',
          revealed: true,
          ends_at: 99,
          revealed_cells: 12,
          revealed_area: {
            center: {
              x: 3,
              y: 4,
            },
            radius: 2,
          },
          sites_spawned: 1,
          copies_awakened: 0,
          resources: null,
          troops_lost: 0,
        },
      },
    })
  })

  it('activate sends no target when none is given, no area when nothing was revealed, and 404s a vanished copy', async () => {
    vi.mocked(activateRelicPower).mockResolvedValue({
      power_id: 'p2',
      revealed: false,
      ends_at: null,
      summary: {
        revealed_cells: 0,
        revealed_center: null,
        revealed_radius: 0,
        sites_spawned: 0,
        copies_awakened: 2,
        resources: null,
        troops_lost: 3,
      },
    } as never)
    const call = await callHandler(relicActivateHandler, {
      params: { copy_id: SOME_ID },
      body: {
        power_id: 'p2',
        target: 'here',
      },
    })
    expect(vi.mocked(activateRelicPower).mock.calls[0][0].target).toBeUndefined()
    expect((call.body as { data: { outcome: { revealed_area: unknown } } }).data.outcome.revealed_area).toBeNull()

    vi.mocked(getRelicCopyView).mockResolvedValue(null as never)
    expect(errorMessage(await callHandler(relicActivateHandler, {
      params: { copy_id: SOME_ID },
      body: { power_id: 'p2' },
    }))).toBe(RelicError.NOT_FOUND)
  })

  it('study starts an awakening or a plain study', async () => {
    await callHandler(relicStudyHandler, {
      params: { copy_id: SOME_ID },
      body: { kind: 'awaken' },
    })
    const call = await callHandler(relicStudyHandler, {
      params: { copy_id: SOME_ID },
      body: { kind: 'whatever' },
    })
    expect(vi.mocked(startRelicStudy).mock.calls.map(([ args ]) => args.kind)).toEqual([
      'awaken',
      'study',
    ])
    expect(call.body).toEqual({
      status: 'ok',
      data: COPY_VIEW,
    })
  })

  it('cancels a study and answers the copy', async () => {
    const call = await callHandler(relicCancelStudyHandler, { params: { copy_id: SOME_ID } })
    expect(cancelRelicStudy).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      copy_id: SOME_ID,
    })
    expect(call.body).toEqual({
      status: 'ok',
      data: COPY_VIEW,
    })
    expect(errorMessage(await callHandler(relicCancelStudyHandler, { params: {} }))).toBe(RelicError.NOT_FOUND)
  })

  it('transfer refuses a malformed target city, then moves the copy', async () => {
    expect(errorMessage(await callHandler(relicTransferHandler, {
      params: { copy_id: SOME_ID },
      body: { city_id: 42 },
    }))).toBe(RelicError.INVALID_TRANSFER_TARGET)
    expect(transferRelic).not.toHaveBeenCalled()

    const call = await callHandler(relicTransferHandler, {
      params: { copy_id: SOME_ID },
      body: { city_id: SOME_ID },
    })
    expect(transferRelic).toHaveBeenCalledWith(expect.objectContaining({
      player_id: HANDLER_PLAYER_ID,
      copy_id: SOME_ID,
      city_id: SOME_ID,
    }))
    expect(call.body).toEqual({
      status: 'ok',
      data: COPY_VIEW,
    })
  })
})
