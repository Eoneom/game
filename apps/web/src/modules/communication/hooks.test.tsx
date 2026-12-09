import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatChannel, CommunicationError } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { radioError, radioInfo } from '#ui/radio/store'
import { createQueryWrapper, nok, ok } from '../../test-utils/query'
import {
  mailKeys,
  useCountUnreadMail,
  useDeleteMail,
  useGetMail,
  useListMail,
  useMarkMailUnread,
  usePlayerSearch,
  useSendMail,
} from './mail/hooks'
import {
  useCountUnreadReports,
  useGetReport,
  useListReports,
  useMarkAllReportsAsRead,
  useMarkReportUnread,
} from './report/hooks'
import { prependChatMessage, useChatHistory, usePostChatMessage } from './chat/hooks'

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('#ui/radio/store', async importOriginal => ({
  ...await importOriginal<typeof import('#ui/radio/store')>(),
  radioError: vi.fn(),
  radioInfo: vi.fn(),
}))

const settle = async (run: () => Promise<unknown>) => {
  await act(async () => {
    await run().catch(() => undefined)
  })
}

const message = (id: string) => ({ id, body: `message ${id}` })

describe('communication hooks', () => {
  beforeEach(() => {
    vi.mocked(radioError).mockClear()
    vi.mocked(radioInfo).mockClear()
  })
  afterEach(() => vi.restoreAllMocks())

  describe('letters', () => {
    it('lists a mailbox page and counts the unread letters', async () => {
      const listMail = vi.spyOn(client.communication, 'listMail').mockResolvedValue(ok({ mails: [], total: 0 }) as never)
      vi.spyOn(client.communication, 'countUnreadMail').mockResolvedValue(ok({ count: 4 }) as never)
      const { wrapper } = createQueryWrapper()

      const list = renderHook(() => useListMail('sent', 2), { wrapper })
      const count = renderHook(() => useCountUnreadMail(), { wrapper })

      await waitFor(() => expect(list.result.current.data).toEqual({ mails: [], total: 0 }))
      await waitFor(() => expect(count.result.current.data).toBe(4))
      expect(listMail).toHaveBeenCalledWith('tok', { box: 'sent', page: 2 })
    })

    it('opens a letter and refreshes the lists and the unread count', async () => {
      vi.spyOn(client.communication, 'getMail').mockResolvedValue(ok({ id: 'm1', subject: 'Bonjour' }) as never)
      const { wrapper, queryClient } = createQueryWrapper()
      const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

      const { result } = renderHook(() => useGetMail('m1'), { wrapper })

      await waitFor(() => expect(result.current.data).toEqual({ id: 'm1', subject: 'Bonjour' }))
      expect(invalidate).toHaveBeenCalledWith({ queryKey: [ 'mails', 'list' ] })
      expect(invalidate).toHaveBeenCalledWith({ queryKey: mailKeys.unreadCount })
    })

    it('fails to open a letter that is not there', async () => {
      vi.spyOn(client.communication, 'getMail').mockResolvedValue(ok() as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useGetMail('m1'), { wrapper })

      await waitFor(() => expect(result.current.error?.message).toBe('no data'))
    })

    it('sends a letter, confirms it and calls back', async () => {
      const sendMail = vi.spyOn(client.communication, 'sendMail').mockResolvedValue(ok({ id: 'm2' }) as never)
      const onSuccess = vi.fn()
      const { wrapper } = createQueryWrapper()
      const body = { recipient_name: 'Commandant', subject: 'Salut', body: 'Texte' }

      const { result } = renderHook(() => useSendMail({ onSuccess }), { wrapper })
      await act(() => result.current.mutateAsync(body as never))

      expect(sendMail).toHaveBeenCalledWith('tok', body)
      expect(radioInfo).toHaveBeenCalledWith('Lettre envoyée')
      expect(onSuccess).toHaveBeenCalled()
    })

    it('explains a refused letter', async () => {
      vi.spyOn(client.communication, 'sendMail').mockResolvedValue(nok(CommunicationError.RECIPIENT_NOT_FOUND) as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useSendMail(), { wrapper })
      await settle(() => result.current.mutateAsync({} as never))

      expect(radioInfo).not.toHaveBeenCalled()
      expect(radioError).toHaveBeenCalledWith('Destinataire introuvable')
    })

    it('marks a letter unread and deletes one', async () => {
      const markMail = vi.spyOn(client.communication, 'markMail').mockResolvedValue(ok() as never)
      const deleteMail = vi.spyOn(client.communication, 'deleteMail').mockResolvedValue(ok() as never)
      const onDeleted = vi.fn()
      const { wrapper } = createQueryWrapper()

      const mark = renderHook(() => useMarkMailUnread(), { wrapper })
      const remove = renderHook(() => useDeleteMail({ onSuccess: onDeleted }), { wrapper })
      await act(() => mark.result.current.mutateAsync('m1'))
      await act(() => remove.result.current.mutateAsync('m1'))

      expect(markMail).toHaveBeenCalledWith('tok', { mail_id: 'm1', was_read: false })
      expect(deleteMail).toHaveBeenCalledWith('tok', { mail_id: 'm1' })
      expect(radioInfo).toHaveBeenCalledWith('Lettre supprimée')
      expect(onDeleted).toHaveBeenCalled()
    })

    it('reports refusals to mark or delete a letter', async () => {
      vi.spyOn(client.communication, 'markMail').mockResolvedValue(nok(CommunicationError.REPORT_NOT_OWNER) as never)
      vi.spyOn(client.communication, 'deleteMail').mockResolvedValue(nok(CommunicationError.REPORT_NOT_FOUND) as never)
      const { wrapper } = createQueryWrapper()

      const mark = renderHook(() => useMarkMailUnread(), { wrapper })
      const remove = renderHook(() => useDeleteMail(), { wrapper })
      await settle(() => mark.result.current.mutateAsync('m1'))
      await settle(() => remove.result.current.mutateAsync('m1'))

      expect(radioError).toHaveBeenCalledWith('Vous n\'êtes pas propriétaire de ce rapport')
      expect(radioError).toHaveBeenCalledWith('Rapport introuvable')
    })

    it('searches players from two trimmed characters on', async () => {
      const search = vi.spyOn(client.player, 'search').mockResolvedValue(ok({ players: [ { id: 'p1' } ] }) as never)
      const { wrapper } = createQueryWrapper()

      const { result, rerender } = renderHook(({ q }) => usePlayerSearch(q), { wrapper, initialProps: { q: ' a ' } })
      expect(search).not.toHaveBeenCalled()

      rerender({ q: ' ab ' })
      await waitFor(() => expect(result.current.data).toEqual([ { id: 'p1' } ]))
      expect(search).toHaveBeenCalledWith('tok', { q: 'ab' })
    })

    it('answers an empty player list when the search has no data', async () => {
      vi.spyOn(client.player, 'search').mockResolvedValue(ok() as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => usePlayerSearch('abc'), { wrapper })

      await waitFor(() => expect(result.current.data).toEqual([]))
    })
  })

  describe('reports', () => {
    it('lists a page of reports with its paging', async () => {
      const listReport = vi.spyOn(client.communication, 'listReport').mockResolvedValue(ok({ reports: [ { id: 'r1' } ], total: 21, page_size: 20 }) as never)
      vi.spyOn(client.communication, 'countUnread').mockResolvedValue(ok({ count: 2 }) as never)
      const { wrapper } = createQueryWrapper()

      const list = renderHook(() => useListReports(2, false), { wrapper })
      const count = renderHook(() => useCountUnreadReports(), { wrapper })

      await waitFor(() => expect(list.result.current.data).toEqual({ reports: [ { id: 'r1' } ], total: 21, page_size: 20, page: 2 }))
      await waitFor(() => expect(count.result.current.data).toBe(2))
      expect(listReport).toHaveBeenCalledWith('tok', { page: 2, was_read: false })
    })

    it('marks an unread report read when it is opened', async () => {
      vi.spyOn(client.communication, 'getReport').mockResolvedValue(ok({ id: 'r1', was_read: false }) as never)
      const markReport = vi.spyOn(client.communication, 'markReport').mockResolvedValue(ok() as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useGetReport('r1'), { wrapper })

      await waitFor(() => expect(result.current.data).toEqual({ id: 'r1', was_read: true }))
      expect(markReport).toHaveBeenCalledWith('tok', { report_id: 'r1', was_read: true })
    })

    it('patches the opened row in the cached lists and refetches only the unread count (slice 075)', async () => {
      vi.spyOn(client.communication, 'getReport').mockResolvedValue(ok({ id: 'r1', was_read: false }) as never)
      vi.spyOn(client.communication, 'markReport').mockResolvedValue(ok() as never)
      const { wrapper, queryClient } = createQueryWrapper()
      const page = { reports: [ { id: 'r2', was_read: false }, { id: 'r1', was_read: false } ], total: 2, page_size: 10, page: 1 }
      queryClient.setQueryData([ 'reports', 1, undefined ], page)
      queryClient.setQueryData([ 'reports', 1, false ], page)
      queryClient.setQueryData([ 'reports', 2, undefined ], { ...page, reports: [ { id: 'r9', was_read: true } ] })
      const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

      const { result } = renderHook(() => useGetReport('r1'), { wrapper })
      await waitFor(() => expect(result.current.data).toEqual({ id: 'r1', was_read: true }))

      const expected = [ { id: 'r2', was_read: false }, { id: 'r1', was_read: true } ]
      expect(queryClient.getQueryData<typeof page>([ 'reports', 1, undefined ])?.reports).toEqual(expected)
      expect(queryClient.getQueryData<typeof page>([ 'reports', 1, false ])?.reports).toEqual(expected)
      expect(queryClient.getQueryData<typeof page>([ 'reports', 2, undefined ])?.reports).toEqual([ { id: 'r9', was_read: true } ])
      expect(invalidate).toHaveBeenCalledTimes(1)
      expect(invalidate).toHaveBeenCalledWith({ queryKey: [ 'reports', 'unread-count' ] })
    })

    it('marks a report unread and refetches the lists (slice 075)', async () => {
      const markReport = vi.spyOn(client.communication, 'markReport').mockResolvedValue(ok() as never)
      const { wrapper, queryClient } = createQueryWrapper()
      const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

      const { result } = renderHook(() => useMarkReportUnread(), { wrapper })
      await settle(() => result.current.mutateAsync('r1'))

      expect(markReport).toHaveBeenCalledWith('tok', { report_id: 'r1', was_read: false })
      expect(invalidate).toHaveBeenCalledWith({ queryKey: [ 'reports' ] })
    })

    it('reports a refusal to mark a report unread', async () => {
      vi.spyOn(client.communication, 'markReport').mockResolvedValue(nok(CommunicationError.REPORT_NOT_FOUND) as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useMarkReportUnread(), { wrapper })
      await settle(() => result.current.mutateAsync('r1'))

      expect(radioError).toHaveBeenCalledWith('Rapport introuvable')
    })

    it('does not mark an already read report again', async () => {
      vi.spyOn(client.communication, 'getReport').mockResolvedValue(ok({ id: 'r1', was_read: true }) as never)
      const markReport = vi.spyOn(client.communication, 'markReport')
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useGetReport('r1'), { wrapper })

      await waitFor(() => expect(result.current.data).toEqual({ id: 'r1', was_read: true }))
      expect(markReport).not.toHaveBeenCalled()
    })

    it('fails the report read when marking it read is refused', async () => {
      vi.spyOn(client.communication, 'getReport').mockResolvedValue(ok({ id: 'r1', was_read: false }) as never)
      vi.spyOn(client.communication, 'markReport').mockResolvedValue(nok(CommunicationError.REPORT_NOT_OWNER) as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useGetReport('r1'), { wrapper })

      await waitFor(() => expect(result.current.error?.message).toBe(CommunicationError.REPORT_NOT_OWNER))
    })

    it('marks every report read, or says why not', async () => {
      const markAll = vi.spyOn(client.communication, 'markAllReports')
        .mockResolvedValueOnce(ok() as never)
        .mockResolvedValueOnce(nok(CommunicationError.RATE_LIMITED) as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useMarkAllReportsAsRead(), { wrapper })
      await act(() => result.current.mutateAsync())
      await settle(() => result.current.mutateAsync())

      expect(markAll).toHaveBeenCalledTimes(2)
      expect(radioError).toHaveBeenCalledWith('Trop de messages, patientez')
    })
  })

  describe('chat', () => {
    it('pages the history backwards from the oldest message of the last page', async () => {
      const history = vi.spyOn(client.communication, 'getChatHistory')
        .mockResolvedValueOnce(ok({ messages: [ message('3'), message('2') ], has_more: true }) as never)
        .mockResolvedValueOnce(ok({ messages: [ message('1') ], has_more: false }) as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useChatHistory(ChatChannel.FACTION, true), { wrapper })
      await waitFor(() => expect(result.current.hasNextPage).toBe(true))
      await act(() => result.current.fetchNextPage())

      await waitFor(() => expect(result.current.data?.pages).toHaveLength(2))
      expect(history).toHaveBeenNthCalledWith(1, 'tok', { channel: ChatChannel.FACTION, before: undefined, limit: 50 })
      expect(history).toHaveBeenNthCalledWith(2, 'tok', { channel: ChatChannel.FACTION, before: '2', limit: 50 })
      expect(result.current.hasNextPage).toBe(false)
    })

    it('does not read a closed channel', () => {
      const history = vi.spyOn(client.communication, 'getChatHistory')
      const { wrapper } = createQueryWrapper()

      renderHook(() => useChatHistory(ChatChannel.GLOBAL, false), { wrapper })

      expect(history).not.toHaveBeenCalled()
    })

    it('puts a new message on top of the history once, and ignores an empty history', () => {
      const { queryClient } = createQueryWrapper()
      const key = [ 'chat', ChatChannel.GLOBAL ]
      prependChatMessage(queryClient, ChatChannel.GLOBAL, message('9') as never)
      expect(queryClient.getQueryData(key)).toBeUndefined()

      queryClient.setQueryData(key, {
        pages: [ { messages: [ message('2') ], has_more: true }, { messages: [ message('1') ], has_more: false } ],
        pageParams: [ undefined, '2' ],
      })
      prependChatMessage(queryClient, ChatChannel.GLOBAL, message('3') as never)
      prependChatMessage(queryClient, ChatChannel.GLOBAL, message('3') as never)

      expect(queryClient.getQueryData(key)).toEqual({
        pages: [ { messages: [ message('3'), message('2') ], has_more: true }, { messages: [ message('1') ], has_more: false } ],
        pageParams: [ undefined, '2' ],
      })
    })

    it('posts a message on the channel and shows it at once', async () => {
      const post = vi.spyOn(client.communication, 'postChatMessage').mockResolvedValue(ok(message('5')) as never)
      const onSuccess = vi.fn()
      const { wrapper, queryClient } = createQueryWrapper()
      queryClient.setQueryData([ 'chat', ChatChannel.ALLIANCE ], { pages: [ { messages: [], has_more: false } ], pageParams: [ undefined ] })

      const { result } = renderHook(() => usePostChatMessage(ChatChannel.ALLIANCE, { onSuccess }), { wrapper })
      await act(() => result.current.mutateAsync('Salut'))

      expect(post).toHaveBeenCalledWith('tok', { channel: ChatChannel.ALLIANCE, body: 'Salut' })
      expect(queryClient.getQueryData([ 'chat', ChatChannel.ALLIANCE ])).toEqual({
        pages: [ { messages: [ message('5') ], has_more: false } ],
        pageParams: [ undefined ],
      })
      expect(onSuccess).toHaveBeenCalled()
    })

    it('says to slow down when the chat refuses a message', async () => {
      vi.spyOn(client.communication, 'postChatMessage').mockResolvedValue(nok(CommunicationError.RATE_LIMITED) as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => usePostChatMessage(ChatChannel.GLOBAL), { wrapper })
      await settle(() => result.current.mutateAsync('Salut'))

      expect(radioError).toHaveBeenCalledWith('Trop de messages, patientez')
    })
  })
})
