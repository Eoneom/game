import { useMutation } from '@tanstack/react-query'
import type { BugReportCreateRequest } from '@eoneom/api-client'

import { useAuth } from '#auth/context'
import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'

/** `POST /api/bug-report` (slice 063). Errors are shown in the form, so the text stays where it was typed. */
export const useSendBugReport = ({ onSuccess }: { onSuccess?: () => void } = {}) => {
  const { token } = useAuth()
  return useMutation({
    mutationFn: async (body: BugReportCreateRequest) => {
      if (!token) throw new Error('token:not-found')
      const res = await client.bugReport.create(token, body)
      if (isError(res)) throw new Error(res.error_code)
      return res.data
    },
    onSuccess: () => onSuccess?.(),
  })
}
