import { createFileRoute } from '@tanstack/react-router'

import type { MailPageSearch } from '#communication/mail/page'

const optionalString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined

export const Route = createFileRoute('/inbox/mail')({
  validateSearch: (search: Record<string, unknown>): MailPageSearch => ({
    box: search.box === 'sent' ? 'sent' : search.box === 'inbox' ? 'inbox' : undefined,
    mail_id: optionalString(search.mail_id),
    view: search.view === 'compose' || search.view === 'blocked' ? search.view : undefined,
    to: optionalString(search.to),
    reply_to: optionalString(search.reply_to),
  }),
})
