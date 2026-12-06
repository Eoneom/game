import { closeBugReport } from '#app/command/bug-report/close'
import { reopenBugReport } from '#app/command/bug-report/reopen'
import {
  getAdminBugReport,
  listAdminBugReports,
} from '#app/query/bug-report/admin'
import { BugReportError } from '#core/bug-report/error'
import {
  HANDLER_PLAYER_ID,
  SOME_ID,
  callHandler,
  errorMessage,
} from '#web/test-support/handler'
import {
  adminBugReportCloseHandler,
  adminBugReportGetHandler,
  adminBugReportReopenHandler,
  adminBugReportsListHandler,
} from './index'

vi.mock('#app/command/bug-report/close')
vi.mock('#app/command/bug-report/reopen')
vi.mock('#app/query/bug-report/admin')

const REPORT = {
  id: SOME_ID,
  status: 'open',
}

describe('admin bug report handlers (slice 063)', () => {
  beforeEach(() => {
    vi.mocked(getAdminBugReport).mockResolvedValue(REPORT as never)
    vi.mocked(listAdminBugReports).mockResolvedValue({ reports: [] } as never)
  })

  afterEach(() => {
    vi.resetAllMocks()
  })

  it('filters by status (open by default, all for anything else) and reads the page', async () => {
    const cases: [Record<string, unknown>, unknown, number][] = [
      [ {}, 'open', 1 ],
      [ {
        status: 'open',
        page: '3',
      }, 'open', 3 ],
      [ {
        status: 'closed',
        page: '0',
      }, 'closed', 1 ],
      [ {
        status: 'all',
        page: 'abc',
      }, null, 1 ],
    ]
    for (const [ query ] of cases) {
      expect((await callHandler(adminBugReportsListHandler, { query })).body).toEqual({
        status: 'ok',
        data: { reports: [] },
      })
    }
    expect(vi.mocked(listAdminBugReports).mock.calls.map(([ args ]) => [ args.status, args.page ])).toEqual(cases.map(([ , status, page ]) => [ status, page ]))
  })

  it('answers one report and refuses a malformed id', async () => {
    expect((await callHandler(adminBugReportGetHandler, { params: { report_id: SOME_ID } })).body).toEqual({
      status: 'ok',
      data: REPORT,
    })
    expect(errorMessage(await callHandler(adminBugReportGetHandler, { params: { report_id: '7' } }))).toBe(BugReportError.NOT_FOUND)
    expect(errorMessage(await callHandler(adminBugReportGetHandler))).toBe(BugReportError.NOT_FOUND)
  })

  it('closes a report in the admin\'s name with the outcome and note', async () => {
    const call = await callHandler(adminBugReportCloseHandler, {
      params: { report_id: SOME_ID },
      body: {
        outcome: 'fixed',
        note: 'Thanks',
      },
    })
    expect(closeBugReport).toHaveBeenCalledWith({
      report_id: SOME_ID,
      admin_id: HANDLER_PLAYER_ID,
      outcome: 'fixed',
      note: 'Thanks',
    })
    expect(call.body).toEqual({
      status: 'ok',
      data: REPORT,
    })
    await callHandler(adminBugReportCloseHandler, {
      params: { report_id: SOME_ID },
      body: undefined,
    })
    expect(vi.mocked(closeBugReport).mock.calls[1][0]).toMatchObject({
      outcome: undefined,
      note: undefined,
    })
    expect(errorMessage(await callHandler(adminBugReportCloseHandler, { params: { report_id: 'x' } }))).toBe(BugReportError.NOT_FOUND)
  })

  it('reopens a report', async () => {
    const call = await callHandler(adminBugReportReopenHandler, { params: { report_id: SOME_ID } })
    expect(reopenBugReport).toHaveBeenCalledWith({ report_id: SOME_ID })
    expect(call.body).toEqual({
      status: 'ok',
      data: REPORT,
    })
    expect(errorMessage(await callHandler(adminBugReportReopenHandler))).toBe(BugReportError.NOT_FOUND)
  })

  it('passes a failing list to the error middleware', async () => {
    vi.mocked(listAdminBugReports).mockRejectedValue(new Error('db'))
    expect(errorMessage(await callHandler(adminBugReportsListHandler))).toBe('db')
  })
})
