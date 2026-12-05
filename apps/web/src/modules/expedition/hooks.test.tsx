import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ExpeditionError } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { radioError } from '#ui/radio/store'
import { createQueryWrapper, nok, ok } from '../../test-utils/query'
import { settle } from '../../test-utils/radio-mock'
import {
  expeditionKeys,
  siteAt,
  useChooseExpeditionChoice,
  useExpeditionEvent,
  useJournal,
  useJournalFragment,
  useMarkJournalOpened,
  useWorldSites,
} from './hooks'

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('#ui/radio/store', async importOriginal => ({
  ...await importOriginal<typeof import('#ui/radio/store')>(),
  radioError: vi.fn(),
}))

const site = (x: number, y: number, kind: 'public' | 'private', id: string) => ({ id, kind, coordinates: { x, y } })

describe('expedition hooks', () => {
  beforeEach(() => vi.mocked(radioError).mockClear())
  afterEach(() => vi.restoreAllMocks())

  it('keys the sites by cell, a private site winning over a public one', async () => {
    vi.spyOn(client.world, 'getSites').mockResolvedValue(ok({
      sites: [
        site(1, 1, 'public', 'pub-1'),
        site(1, 1, 'private', 'priv-1'),
        site(1, 1, 'public', 'pub-2'),
        site(2, 3, 'public', 'pub-3'),
      ],
    }) as never)
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useWorldSites(), { wrapper })

    await waitFor(() => expect(result.current.data?.size).toBe(2))
    expect(siteAt(result.current.data, { x: 1, y: 1 })?.id).toBe('priv-1')
    expect(siteAt(result.current.data, { x: 2, y: 3 })?.id).toBe('pub-3')
    expect(siteAt(result.current.data, { x: 9, y: 9 })).toBeUndefined()
    expect(siteAt(result.current.data, null)).toBeUndefined()
    expect(siteAt(undefined, { x: 1, y: 1 })).toBeUndefined()
  })

  it('reads a site event only with an id', async () => {
    const get = vi.spyOn(client.expedition, 'get').mockResolvedValue(ok({ id: 'e1', choices: [] }) as never)
    const { wrapper } = createQueryWrapper()

    const none = renderHook(() => useExpeditionEvent(undefined), { wrapper })
    const one = renderHook(() => useExpeditionEvent('e1'), { wrapper })

    await waitFor(() => expect(one.result.current.data).toEqual({ id: 'e1', choices: [] }))
    expect(none.result.current.fetchStatus).toBe('idle')
    expect(get).toHaveBeenCalledWith('tok', 'e1')
  })

  it('sends the chosen option and shows the answered result', async () => {
    const choose = vi.spyOn(client.expedition, 'choose').mockResolvedValue(ok({ id: 'e1', resolved: true }) as never)
    const { wrapper, queryClient } = createQueryWrapper()

    const { result } = renderHook(() => useChooseExpeditionChoice('e1'), { wrapper })
    await act(() => result.current.mutateAsync('fight'))

    expect(choose).toHaveBeenCalledWith('tok', { site_event_id: 'e1', choice_id: 'fight' })
    expect(queryClient.getQueryData(expeditionKeys.event('e1'))).toEqual({ id: 'e1', resolved: true })
  })

  it('explains a refused choice', async () => {
    vi.spyOn(client.expedition, 'choose').mockResolvedValue(nok(ExpeditionError.EVENT_ALREADY_RESOLVED) as never)
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useChooseExpeditionChoice('e1'), { wrapper })
    await settle(() => result.current.mutateAsync('fight'))

    expect(radioError).toHaveBeenCalledWith('Vos troupes ont déjà reçu leurs ordres.')
  })

  it('reads the Journal and a fragment, which refreshes the Journal', async () => {
    vi.spyOn(client.journal, 'overview').mockResolvedValue(ok({ arcs: [], unread: 1, opened: false }) as never)
    const fragment = vi.spyOn(client.journal, 'fragment').mockResolvedValue(ok({ id: 'f1', text: 'Les murs tiennent.' }) as never)
    const { wrapper, queryClient } = createQueryWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    const journal = renderHook(() => useJournal(), { wrapper })
    const read = renderHook(() => useJournalFragment('f1'), { wrapper })

    await waitFor(() => expect(journal.result.current.data).toEqual({ arcs: [], unread: 1, opened: false }))
    await waitFor(() => expect(read.result.current.data).toEqual({ id: 'f1', text: 'Les murs tiennent.' }))
    expect(fragment).toHaveBeenCalledWith('tok', 'f1')
    expect(invalidate).toHaveBeenCalledWith({ queryKey: expeditionKeys.journal, exact: true })
  })

  it('marks the cached Journal opened, and leaves an empty cache alone', async () => {
    const opened = vi.spyOn(client.journal, 'opened').mockResolvedValue(ok({}) as never)
    const { wrapper, queryClient } = createQueryWrapper()

    const { result } = renderHook(() => useMarkJournalOpened(), { wrapper })
    await act(() => result.current.mutateAsync())
    expect(queryClient.getQueryData(expeditionKeys.journal)).toBeUndefined()

    queryClient.setQueryData(expeditionKeys.journal, { arcs: [], opened: false })
    await act(() => result.current.mutateAsync())

    expect(opened).toHaveBeenCalledTimes(2)
    expect(queryClient.getQueryData(expeditionKeys.journal)).toEqual({ arcs: [], opened: true })
  })
})
