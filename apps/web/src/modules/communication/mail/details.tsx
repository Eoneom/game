import React from 'react'
import {
  AbuseReportKind,
  GAME_LETTER_SENDER_NAME,
  type CommunicationGetMailDataResponse,
  type CommunicationMailBox,
} from '@eoneom/api-client'

import { formatDate } from '#helpers/transform'
import { Button } from '#ui/button'
import { ConfirmButton } from '#ui/confirm-button'
import { LinkifiedText } from '#ui/linkified-text'
import { useDeleteMail, useMarkMailUnread } from '#communication/mail/hooks'
import { promptAbuseReason, useReportAbuse } from '#communication/abuse-report/hooks'
import { PlayerLink } from '#player/link'

interface Props {
  mail: CommunicationGetMailDataResponse
  box: CommunicationMailBox
  onReply: () => void
  onDeleted: () => void
}

export const MailDetails: React.FC<Props> = ({ mail, box, onReply, onDeleted }) => {
  const deleteMail = useDeleteMail({ onSuccess: onDeleted })
  const markUnread = useMarkMailUnread()
  const reportAbuse = useReportAbuse()

  return (
    <article className="space-y-3">
      <header className="space-y-1">
        <h2 className="m-0 break-words text-heading text-amber">{mail.subject}</h2>
        <p className="m-0 text-meta text-amber-dim">
          De <strong>{mail.sender ? <PlayerLink id={mail.sender.id} name={mail.sender.name} /> : GAME_LETTER_SENDER_NAME}</strong>
          {' '}à <strong><PlayerLink id={mail.recipient.id} name={mail.recipient.name} /></strong> · {formatDate(mail.sent_at)}
        </p>
      </header>
      <p className="m-0 max-w-[72ch] whitespace-pre-wrap break-words text-body text-ink"><LinkifiedText text={mail.body} /></p>
      <div className="flex flex-wrap gap-2">
        {/* Letters from the game (slice 063) cannot be replied to or reported. */}
        {!mail.from_game && <Button onClick={onReply}>Répondre</Button>}
        {box === 'inbox' && (
          <Button variant="ghost" disabled={markUnread.isPending} onClick={() => markUnread.mutate(mail.id)}>
            Marquer non lu
          </Button>
        )}
        <ConfirmButton variant="danger" disabled={deleteMail.isPending} onConfirm={() => deleteMail.mutate(mail.id)}>
          Supprimer
        </ConfirmButton>
        {box === 'inbox' && !mail.from_game && (
          <Button
            variant="ghost"
            disabled={reportAbuse.isPending}
            onClick={() => {
              const reason = promptAbuseReason()
              if (reason === null) return
              reportAbuse.mutate({
                kind: AbuseReportKind.MAIL,
                message_id: mail.id,
                ...(reason ? { reason } : {}),
              })
            }}
          >
            Signaler
          </Button>
        )}
      </div>
    </article>
  )
}
