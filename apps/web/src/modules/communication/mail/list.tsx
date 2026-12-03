import React from 'react'
import classNames from 'classnames'
import { GAME_LETTER_SENDER_NAME, type CommunicationMailBox, type CommunicationMailItem } from '@eoneom/api-client'

import { formatDate } from '#helpers/transform'
import { Button } from '#ui/button'

const BOXES: { box: CommunicationMailBox; label: string }[] = [
  { box: 'inbox', label: 'Reçus' },
  { box: 'sent', label: 'Envoyés' },
]

interface Props {
  box: CommunicationMailBox
  mails: CommunicationMailItem[]
  currentPage: number
  total: number
  pageSize: number
  selectedMailId: string | null
  onBoxChange: (box: CommunicationMailBox) => void
  onPageChange: (page: number) => void
  onMailSelect: (mailId: string) => void
  onCompose: () => void
  onShowBlocked: () => void
}

export const MailList: React.FC<Props> = ({
  box,
  mails,
  currentPage,
  total,
  pageSize,
  selectedMailId,
  onBoxChange,
  onPageChange,
  onMailSelect,
  onCompose,
  onShowBlocked,
}) => {
  const totalPages = pageSize > 0 ? Math.ceil(total / pageSize) : 0

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1">
          {BOXES.map(({ box: value, label }) => (
            <button
              key={value}
              type="button"
              className={classNames(
                'rounded-sm border px-2 py-1 text-caption uppercase tracking-wider transition',
                box === value
                  ? 'neon-amber motion-safe-neon border-amber/50 bg-chrome text-amber'
                  : 'border-rust/40 text-amber-dim hover:border-rust hover:text-amber'
              )}
              onClick={() => onBoxChange(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          <Button variant="ghost" onClick={onShowBlocked}>Joueurs bloqués</Button>
          <Button onClick={onCompose}>Écrire</Button>
        </div>
      </div>
      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-2 text-meta text-amber-dim">
          <p className="m-0">Page {currentPage}/{totalPages}</p>
          <div className="flex gap-1">
            <Button disabled={currentPage <= 1} onClick={() => onPageChange(currentPage - 1)} variant="ghost">
              Précédente
            </Button>
            <Button disabled={currentPage >= totalPages} onClick={() => onPageChange(currentPage + 1)} variant="ghost">
              Suivante
            </Button>
          </div>
        </div>
      )}
      {mails.length === 0 && (
        <p className="m-0 text-body text-label">{box === 'inbox' ? 'Aucune lettre reçue.' : 'Aucune lettre envoyée.'}</p>
      )}
      <ul className="m-0 list-none space-y-2 p-0">
        {mails.map(mail => (
          <li
            key={mail.id}
            className={classNames(
              'rounded-sm border transition hover:border-amber/50',
              selectedMailId === mail.id && 'border-amber/60',
              mail.was_read
                ? 'border-rust/30 bg-chrome/40 text-amber-dim'
                : 'neon-amber motion-safe-neon border-amber/40 bg-chrome text-amber'
            )}
          >
            {/* A real button (accessibility pass): the clickable row was out of reach of the keyboard. */}
            <button
              type="button"
              aria-current={selectedMailId === mail.id ? 'true' : undefined}
              className="block w-full cursor-pointer p-2 text-left"
              onClick={() => onMailSelect(mail.id)}
            >
              <span className="flex justify-between gap-2 text-meta">
                <span className="uppercase tracking-wider text-label">
                  {box === 'inbox' ? `De ${mail.sender?.name ?? GAME_LETTER_SENDER_NAME}` : `À ${mail.recipient.name}`}
                  {/* Unread is told in words too, not only by the amber glow. */}
                  {mail.was_read ? null : <span className="ml-2 font-semibold normal-case tracking-normal text-amber">· non lu</span>}
                </span>
                <time dateTime={new Date(mail.sent_at).toISOString()}>{formatDate(mail.sent_at)}</time>
              </span>
              <span className="mt-1 block truncate text-body">{mail.subject}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
