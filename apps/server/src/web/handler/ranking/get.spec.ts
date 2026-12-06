import { RankingListQuery } from '#query/ranking/list'
import { RankingMeQuery } from '#query/ranking/me'
import { RankingCategory } from '#core/ranking/value/category'
import { RankingKind } from '#core/ranking/value/kind'
import {
  HANDLER_PLAYER_ID,
  callHandler,
} from '#web/test-support/handler'
import {
  rankingListHandler,
  rankingMeHandler,
} from './get'

describe('ranking handlers (slice 034)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('lists a ranking page with the asked category, kind and page', async () => {
    const run = vi.spyOn(RankingListQuery.prototype, 'run').mockResolvedValue({
      computed_at: 5,
      page: 2,
      total: 120,
      rows: [],
    } as never)
    const call = await callHandler(rankingListHandler, {
      query: {
        category: RankingCategory.MILITARY,
        kind: RankingKind.ALLIANCE,
        page: '2',
      },
    })
    expect(run).toHaveBeenCalledWith({
      category: RankingCategory.MILITARY,
      kind: RankingKind.ALLIANCE,
      page: 2,
    })
    expect(call.body).toEqual({
      status: 'ok',
      data: {
        computed_at: 5,
        category: RankingCategory.MILITARY,
        kind: RankingKind.ALLIANCE,
        page: 2,
        page_size: 50,
        total: 120,
        rows: [],
      },
    })
  })

  it('falls back to the global player ranking, page 1, for unknown values', async () => {
    const run = vi.spyOn(RankingListQuery.prototype, 'run').mockResolvedValue({
      computed_at: null,
      page: 1,
      total: 0,
      rows: [],
    } as never)
    for (const query of [
      {
        category: 'speed',
        kind: 'clan',
        page: '0',
      },
      { page: [ '1', '2' ] },
      { page: 'last' },
    ]) {
      await callHandler(rankingListHandler, { query })
    }
    for (const [ args ] of run.mock.calls) {
      expect(args).toEqual({
        category: RankingCategory.GLOBAL,
        kind: RankingKind.PLAYER,
        page: 1,
      })
    }
    expect((await callHandler(rankingListHandler, {}, {})).error).toBeInstanceOf(Error)
  })

  it('answers the player\'s own positions', async () => {
    const run = vi.spyOn(RankingMeQuery.prototype, 'run').mockResolvedValue({
      computed_at: 9,
      positions: { global: 3 },
    } as never)
    expect((await callHandler(rankingMeHandler)).body).toEqual({
      status: 'ok',
      data: {
        computed_at: 9,
        positions: { global: 3 },
      },
    })
    expect(run).toHaveBeenCalledWith({ player_id: HANDLER_PLAYER_ID })
    expect((await callHandler(rankingMeHandler, {}, {})).error).toBeInstanceOf(Error)
  })
})
