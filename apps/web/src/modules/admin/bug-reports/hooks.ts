import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  AdminBugReportCloseRequest,
  AdminBugReportStatusFilter,
  GenericResponse,
} from '@eoneom/api-client'

import { useAuth } from '#auth/context'
import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { useAdminSession } from '#admin/session'

const unwrap = <T,>(res: GenericResponse<T>): T => {
  if (isError(res)) throw new Error(res.error_code)
  if (!res.data) throw new Error('no data')
  return res.data
}

export const adminBugReportKeys = {
  all: [ 'admin', 'bug-reports' ] as const,
  list: (status: AdminBugReportStatusFilter, page: number) => [ 'admin', 'bug-reports', 'list', status, page ] as const,
  detail: (report_id: string) => [ 'admin', 'bug-reports', 'detail', report_id ] as const,
  openCount: [ 'admin', 'bug-reports', 'open-count' ] as const,
}

export const useAdminBugReports = ({ status, page }: { status: AdminBugReportStatusFilter, page: number }) => {
  const { token } = useAuth()
  return useQuery({
    queryKey: adminBugReportKeys.list(status, page),
    queryFn: async () => unwrap(await client.admin.getBugReports(token ?? '', { status, page })),
    enabled: Boolean(token),
  })
}

export const useAdminBugReport = (report_id: string | undefined) => {
  const { token } = useAuth()
  return useQuery({
    queryKey: adminBugReportKeys.detail(report_id ?? ''),
    queryFn: async () => unwrap(await client.admin.getBugReport(token ?? '', report_id ?? '')),
    enabled: Boolean(token && report_id),
  })
}

/** Open reports for the console navigation; asked only once the session is known to be an admin's. */
export const useAdminOpenBugReportCount = (): number | null => {
  const { token } = useAuth()
  const { data: session } = useAdminSession()
  const { data } = useQuery({
    queryKey: adminBugReportKeys.openCount,
    queryFn: async () => unwrap(await client.admin.getBugReports(token ?? '', { status: 'open', page: 1 })).open_count,
    enabled: Boolean(token && session?.is_admin),
    refetchInterval: 60_000,
  })
  return data ?? null
}

const useInvalidateBugReports = () => {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: adminBugReportKeys.all })
}

export const useCloseBugReport = ({ onSuccess, onError }: { onSuccess?: () => void, onError?: (err: Error) => void } = {}) => {
  const { token } = useAuth()
  const invalidate = useInvalidateBugReports()
  return useMutation({
    mutationFn: async ({ report_id, body }: { report_id: string, body: AdminBugReportCloseRequest }) => (
      unwrap(await client.admin.closeBugReport(token ?? '', report_id, body))
    ),
    onSuccess: () => {
      void invalidate()
      onSuccess?.()
    },
    onError,
  })
}

export const useReopenBugReport = ({ onSuccess, onError }: { onSuccess?: () => void, onError?: (err: Error) => void } = {}) => {
  const { token } = useAuth()
  const invalidate = useInvalidateBugReports()
  return useMutation({
    mutationFn: async (report_id: string) => unwrap(await client.admin.reopenBugReport(token ?? '', report_id)),
    onSuccess: () => {
      void invalidate()
      onSuccess?.()
    },
    onError,
  })
}
