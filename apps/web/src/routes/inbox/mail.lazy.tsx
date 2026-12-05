import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { MailPage } from '#communication/mail/page'

const InboxMailRoute: React.FC = () => {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  // Opening a letter adds a history entry, so Back closes it (slice 057); switching letters replaces it.
  // `void`: the router reports a failed navigation itself (error component); nothing waits for it.
  return <MailPage search={search} onNavigate={(next) => { void navigate({ search: next, replace: Boolean(search.detail && next.detail) }) }} />
}

export const Route = createLazyFileRoute('/inbox/mail')({
  component: InboxMailRoute,
})
