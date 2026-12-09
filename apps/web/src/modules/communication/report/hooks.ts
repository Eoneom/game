import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { radioError } from '#ui/radio/store'

import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { translateError } from '#helpers/error-translations'
import { useAuth } from '#auth/context'

export const reportKeys = {
  list: (page: number, was_read?: boolean) => [ 'reports', page, was_read ] as const,
  unreadCount: [ 'reports', 'unread-count' ] as const,
  detail: (reportId: string) => [ 'report', reportId ] as const,
}

export const useListReports = (page: number, was_read?: boolean) => {
  const { token } = useAuth()

  return useQuery({
    queryKey: reportKeys.list(page, was_read),
    queryFn: async () => {
      if (!token) throw new Error('empty token')
      const res = await client.communication.listReport(token, { page, was_read })
      if (isError(res)) throw new Error(res.error_code)
      if (!res.data) throw new Error('no data')
      return {
        reports: res.data.reports,
        total: res.data.total,
        page_size: res.data.page_size,
        page,
      }
    },
    enabled: !!token,
  })
}

type ListPage = { reports: { id: string, was_read: boolean }[] }

/** Every cached list page: the opened row's `was_read` becomes `true` in place, no refetch. */
const markReadInLists = (queryClient: QueryClient, reportId: string): void => {
  queryClient.setQueriesData<ListPage>(
    { queryKey: [ 'reports' ], predicate: query => typeof query.queryKey[1] === 'number' },
    page => page && page.reports.some(row => row.id === reportId && !row.was_read)
      ? { ...page, reports: page.reports.map(row => (row.id === reportId ? { ...row, was_read: true } : row)) }
      : page
  )
}

export const useGetReport = (reportId: string | null | undefined) => {
  const { token } = useAuth()
  const queryClient = useQueryClient()

  return useQuery({
    queryKey: reportKeys.detail(reportId ?? ''),
    queryFn: async () => {
      if (!token || !reportId) throw new Error('empty token')
      const res = await client.communication.getReport(token, { report_id: reportId })
      if (isError(res)) throw new Error(res.error_code)
      if (!res.data) throw new Error('no data')

      if (!res.data.was_read) {
        const markRes = await client.communication.markReport(token, {
          report_id: reportId,
          was_read: true,
        })
        if (isError(markRes)) throw new Error(markRes.error_code)
        // Slice 075: the row keeps its place, drawn as read; it moves to « Déjà lus » at the next list fetch.
        markReadInLists(queryClient, reportId)
        queryClient.invalidateQueries({ queryKey: reportKeys.unreadCount })
        return { ...res.data, was_read: true }
      }

      return res.data
    },
    enabled: !!token && !!reportId,
  })
}

export const useMarkAllReportsAsRead = () => {
  const { token } = useAuth()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async () => {
      if (!token) throw new Error('empty token')
      const res = await client.communication.markAllReports(token)
      if (isError(res)) throw new Error(res.error_code)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [ 'reports' ] })
    },
    onError: (err: Error) => radioError(translateError(err.message)),
  })
}

/**
 * « Marquer comme non lu » (slice 075 §1.2): the report comes back under « Non lus ». The caller closes the Detail
 * panel first, which would otherwise mark it read again.
 */
export const useMarkReportUnread = () => {
  const { token } = useAuth()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (reportId: string) => {
      if (!token) throw new Error('empty token')
      const res = await client.communication.markReport(token, { report_id: reportId, was_read: false })
      if (isError(res)) throw new Error(res.error_code)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [ 'reports' ] })
    },
    onError: (err: Error) => radioError(translateError(err.message)),
  })
}

export const useCountUnreadReports = () => {
  const { token } = useAuth()

  return useQuery({
    queryKey: reportKeys.unreadCount,
    queryFn: async () => {
      if (!token) throw new Error('empty token')
      const res = await client.communication.countUnread(token)
      if (isError(res)) throw new Error(res.error_code)
      if (!res.data) throw new Error('no data')
      return res.data.count
    },
    enabled: !!token,
  })
}
