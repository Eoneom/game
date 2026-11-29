import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { BugReportService } from '#core/bug-report/service'
import { MailEntity } from '#core/communication/mail/entity'
import { AppEvent } from '#core/events'
import { id } from '#shared/identification'
import { now } from '#shared/time'

interface CloseBugReportParams {
  report_id: string
  admin_id: string
  outcome: unknown
  note?: unknown
}

/**
 * Closes a report with an outcome and an optional note, and sends the player a letter from the game (slice 063 §5). The
 * letter is announced with the usual `mail:received` event once the transaction commits.
 */
export async function closeBugReport({
  report_id,
  admin_id,
  outcome,
  note
}: CloseBugReportParams): Promise<{ mail_id: string }> {
  const valid_outcome = BugReportService.assertOutcome(outcome)
  const normalized_note = BugReportService.normalizeNote(note)

  return runCommand('bug-report:close', async () => {
    const repository = Factory.getRepository()
    const report = await repository.bug_report.get(report_id)
    const at = now()
    const closed = report.close({
      outcome: valid_outcome,
      note: normalized_note,
      closed_by: admin_id,
      at
    })
    await repository.bug_report.updateStatus(closed)

    const letter = BugReportService.buildClosingLetter({
      description: report.description,
      created_at: report.created_at,
      outcome: valid_outcome,
      note: normalized_note
    })
    const mail = MailEntity.createFromGame({
      id: id(),
      recipient_id: report.player_id,
      subject: letter.subject,
      body: letter.body,
      sent_at: at,
    })
    await repository.mail.create(mail)

    Factory.afterCommit(() => {
      Factory.getEventBus().emit(AppEvent.MailReceived, {
        player_id: mail.recipient_id,
        mail_id: mail.id
      })
    })
    return { mail_id: mail.id }
  })
}
