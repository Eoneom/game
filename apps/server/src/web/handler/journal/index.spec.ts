import { markJournalOpened } from '#app/command/journal/opened'
import {
  getJournalOverview,
  readJournalFragment,
} from '#app/query/journal/overview'
import {
  HANDLER_PLAYER_ID,
  callHandler,
} from '#web/test-support/handler'
import {
  journalFragmentHandler,
  journalOpenedHandler,
  journalOverviewHandler,
} from './index'

vi.mock('#app/command/journal/opened')
vi.mock('#app/query/journal/overview')

describe('journal handlers (slices 049, 059)', () => {
  afterEach(() => {
    vi.resetAllMocks()
  })

  it('answers the overview, marks the journal opened and reads a fragment', async () => {
    vi.mocked(getJournalOverview).mockResolvedValue({ arcs: [] } as never)
    vi.mocked(markJournalOpened).mockResolvedValue({ opened_at: 7 } as never)
    vi.mocked(readJournalFragment).mockResolvedValue({ text: 'Once' } as never)
    expect((await callHandler(journalOverviewHandler)).body).toEqual({
      status: 'ok',
      data: { arcs: [] },
    })
    expect(getJournalOverview).toHaveBeenCalledWith({ player_id: HANDLER_PLAYER_ID })
    expect((await callHandler(journalOpenedHandler)).body).toEqual({
      status: 'ok',
      data: { opened_at: 7 },
    })
    expect((await callHandler(journalFragmentHandler, { params: { fragment_id: 'f1' } })).body).toEqual({
      status: 'ok',
      data: { text: 'Once' },
    })
    await callHandler(journalFragmentHandler)
    expect(vi.mocked(readJournalFragment).mock.calls.map(([ args ]) => args.fragment_id)).toEqual([ 'f1', '' ])
  })

  it('passes a missing player to the error middleware', async () => {
    for (const handler of [ journalOverviewHandler, journalOpenedHandler, journalFragmentHandler ]) {
      expect((await callHandler(handler, {}, {})).error).toBeInstanceOf(Error)
    }
  })
})
