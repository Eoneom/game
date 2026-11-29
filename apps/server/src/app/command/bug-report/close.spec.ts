import type { MockInstance } from 'vitest'
import { closeBugReport } from './close'
import { reopenBugReport } from './reopen'
import { Factory } from '#adapter/factory'
import { AppEventBus } from '#app/event-bus'
import { Repository } from '#app/port/repository/generic'
import { BugReportEntity } from '#core/bug-report/entity'
import { BugReportError } from '#core/bug-report/error'
import { BugReportOutcome } from '#core/bug-report/value'
import { MailEntity } from '#core/communication/mail/entity'
import { AppEvent } from '#core/events'

const REPORT_ID = '0b5b2a49-0f7c-4a5e-9a39-7c0c1a2b3c4d'

const openReport = (): BugReportEntity => BugReportEntity.create({
  id: REPORT_ID,
  player_id: 'player-1',
  description: 'La carte reste noire après un changement de ville',
  context: {},
  status: 'open',
  outcome: null,
  note: null,
  closed_by: null,
  closed_at: null,
  created_at: Date.UTC(2026, 10, 28, 10),
})

describe('closeBugReport / reopenBugReport', () => {
  let stored: BugReportEntity
  let updateStatus: MockInstance
  let mailCreate: MockInstance
  let emit: MockInstance

  beforeEach(() => {
    stored = openReport()
    updateStatus = vi.fn(async (report: BugReportEntity) => {
      stored = report
    })
    mailCreate = vi.fn().mockResolvedValue('id')
    emit = vi.fn()
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      bug_report: {
        get: vi.fn(async () => stored),
        updateStatus,
      },
      mail: { create: mailCreate },
    } as unknown as Repository)
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit } as unknown as AppEventBus)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('closes the report and sends exactly one letter from the game', async () => {
    const { mail_id } = await closeBugReport({
      report_id: REPORT_ID,
      admin_id: 'admin-1',
      outcome: 'fixed',
      note: '  Corrigé dans la version du soir.  '
    })

    expect(stored).toMatchObject({
      status: 'closed',
      outcome: BugReportOutcome.FIXED,
      note: 'Corrigé dans la version du soir.',
      closed_by: 'admin-1',
    })
    expect(stored.closed_at).toEqual(expect.any(Number))

    expect(mailCreate).toHaveBeenCalledTimes(1)
    const mail = mailCreate.mock.calls[0][0] as MailEntity
    expect(mail).toMatchObject({
      id: mail_id,
      sender_id: null,
      recipient_id: 'player-1',
      subject: 'Votre rapport de bug : Corrigé',
      in_reply_to: null,
      delivered: true,
      deleted_by_sender: true,
      deleted_by_recipient: false,
    })
    expect(mail.isFromGame()).toBe(true)
    expect(mail.body).toContain('28 novembre 2026')
    expect(mail.body).toContain('« La carte reste noire après un changement de ville »')
    expect(mail.body).toContain('Le problème est corrigé dans la dernière version')
    expect(mail.body).toContain('Note de l\'équipe :\nCorrigé dans la version du soir.')

    expect(emit).toHaveBeenCalledTimes(1)
    expect(emit).toHaveBeenCalledWith(AppEvent.MailReceived, {
      player_id: 'player-1',
      mail_id
    })
  })

  it('refuses to close twice', async () => {
    await closeBugReport({
      report_id: REPORT_ID,
      admin_id: 'admin-1',
      outcome: 'duplicate'
    })
    await expect(closeBugReport({
      report_id: REPORT_ID,
      admin_id: 'admin-1',
      outcome: 'fixed'
    })).rejects.toThrow(BugReportError.ALREADY_CLOSED)
    expect(mailCreate).toHaveBeenCalledTimes(1)
  })

  it('validates the outcome and the note before touching the report', async () => {
    await expect(closeBugReport({
      report_id: REPORT_ID,
      admin_id: 'admin-1',
      outcome: 'solved'
    })).rejects.toThrow(BugReportError.OUTCOME_INVALID)
    await expect(closeBugReport({
      report_id: REPORT_ID,
      admin_id: 'admin-1',
      outcome: 'fixed',
      note: 'x'.repeat(1001)
    })).rejects.toThrow(BugReportError.NOTE_TOO_LONG)
    expect(updateStatus).not.toHaveBeenCalled()
    expect(mailCreate).not.toHaveBeenCalled()
  })

  it('reopens without any letter', async () => {
    await closeBugReport({
      report_id: REPORT_ID,
      admin_id: 'admin-1',
      outcome: 'not_a_bug'
    })
    mailCreate.mockClear()
    emit.mockClear()

    await reopenBugReport({ report_id: REPORT_ID })

    expect(stored).toMatchObject({
      status: 'open',
      outcome: null,
      note: null,
      closed_by: null,
      closed_at: null,
    })
    expect(mailCreate).not.toHaveBeenCalled()
    expect(emit).not.toHaveBeenCalled()
    await expect(reopenBugReport({ report_id: REPORT_ID })).rejects.toThrow(BugReportError.ALREADY_OPEN)
  })
})
