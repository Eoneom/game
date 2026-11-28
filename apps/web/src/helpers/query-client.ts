import { QueryCache, QueryClient } from '@tanstack/react-query'
import { radioError } from '#ui/radio/store'

import { invalidateSession, isInvalidSessionError } from '#auth/session'
import { isTranslatedError, translateError } from '#helpers/error-translations'

export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      const message = (error as Error).message
      if (isInvalidSessionError(message)) {
        invalidateSession()
        return
      }
      // The generic toast says nothing: keep the failing query and the raw error in the console.
      if (!isTranslatedError(message)) console.error('[query] failed', JSON.stringify(query.queryKey), error)
      radioError(translateError(message))
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 0,
      retry: false,
    },
  },
})
