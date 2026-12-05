import { createLazyFileRoute } from '@tanstack/react-router'

import { AlliancePage } from '#alliance/page'

export const Route = createLazyFileRoute('/alliance/')({
  component: AlliancePage,
})
