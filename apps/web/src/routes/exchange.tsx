import { createFileRoute } from '@tanstack/react-router'
import { ExchangeResource, ExchangeSide } from '@eoneom/api-client'

import type { ExchangePageSearch } from '#exchange/page'
import { pickSearchValue } from '#helpers/search'

export const Route = createFileRoute('/exchange')({
  validateSearch: (search: Record<string, unknown>): ExchangePageSearch => ({
    resource: pickSearchValue(Object.values(ExchangeResource), search.resource),
    side: pickSearchValue(Object.values(ExchangeSide), search.side),
  }),
})
