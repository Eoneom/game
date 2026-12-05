import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FactionCode, GuildCode, GuildError } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { radioError, radioInfo } from '#ui/radio/store'
import { setGuildArtFaction } from '#guild/art'
import { createQueryWrapper, nok, ok } from '../../test-utils/query'
import {
  invalidateGuild,
  useAbandonGuildJob,
  useBuyGuildBoost,
  useCancelGuildJob,
  useConvertInHouse,
  useDeliverGuildJob,
  useGuildBoard,
  useGuildOverview,
  useJoinGuild,
  useLayRoad,
  useLeaveGuild,
  useMapperReveal,
  usePostGuildJob,
  useRaiseBuilding,
  useTakeGuildJob,
} from './hooks'

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('#guild/art', async importOriginal => ({
  ...await importOriginal<typeof import('#guild/art')>(),
  setGuildArtFaction: vi.fn(),
}))
vi.mock('#ui/radio/store', async importOriginal => ({
  ...await importOriginal<typeof import('#ui/radio/store')>(),
  radioError: vi.fn(),
  radioInfo: vi.fn(),
}))

const run = async (mutate: () => Promise<unknown>) => {
  await act(async () => {
    await mutate().catch(() => undefined)
  })
}

describe('guild hooks', () => {
  beforeEach(() => {
    vi.mocked(radioError).mockClear()
    vi.mocked(radioInfo).mockClear()
  })
  afterEach(() => vi.restoreAllMocks())

  it('reads the overview and follows the viewer faction for the guild pictures', async () => {
    vi.spyOn(client.guild, 'overview').mockResolvedValue(ok({ faction_code: FactionCode.THE_SYMBIOSIS, guilds: [] }) as never)
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useGuildOverview(), { wrapper })

    await waitFor(() => expect(result.current.data?.guilds).toEqual([]))
    expect(setGuildArtFaction).toHaveBeenCalledWith(FactionCode.THE_SYMBIOSIS)
  })

  it('reads a guild board only once a guild is chosen', async () => {
    const board = vi.spyOn(client.guild, 'board').mockResolvedValue(ok({ jobs: [] }) as never)
    const { wrapper } = createQueryWrapper()

    const { result, rerender } = renderHook(({ code }) => useGuildBoard(code), {
      wrapper,
      initialProps: { code: null as GuildCode | null },
    })
    expect(board).not.toHaveBeenCalled()

    rerender({ code: GuildCode.BUILDERS })
    await waitFor(() => expect(result.current.data).toEqual({ jobs: [] }))
    expect(board).toHaveBeenCalledWith('tok', { guild_code: GuildCode.BUILDERS })
  })

  it('fails a guild read that answers without data', async () => {
    vi.spyOn(client.guild, 'overview').mockResolvedValue(ok() as never)
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useGuildOverview(), { wrapper })

    await waitFor(() => expect(result.current.error?.message).toBe('no data'))
  })

  it('sends each guild action with its payload and announces it in French', async () => {
    const spies = {
      join: vi.spyOn(client.guild, 'join').mockResolvedValue(ok({}) as never),
      leave: vi.spyOn(client.guild, 'leave').mockResolvedValue(ok({}) as never),
      boost: vi.spyOn(client.guild, 'boost').mockResolvedValue(ok({}) as never),
      post: vi.spyOn(client.guild, 'post').mockResolvedValue(ok({}) as never),
      take: vi.spyOn(client.guild, 'take').mockResolvedValue(ok({}) as never),
      abandon: vi.spyOn(client.guild, 'abandon').mockResolvedValue(ok({}) as never),
      cancel: vi.spyOn(client.guild, 'cancel').mockResolvedValue(ok({}) as never),
      deliver: vi.spyOn(client.guild, 'deliver').mockResolvedValue(ok({}) as never),
      raise: vi.spyOn(client.guild, 'raise').mockResolvedValue(ok({}) as never),
      road: vi.spyOn(client.guild, 'road').mockResolvedValue(ok({}) as never),
    }
    const { wrapper } = createQueryWrapper()
    const hooks = renderHook(() => ({
      join: useJoinGuild(),
      leave: useLeaveGuild(),
      boost: useBuyGuildBoost(),
      post: usePostGuildJob(),
      take: useTakeGuildJob(),
      abandon: useAbandonGuildJob(),
      cancel: useCancelGuildJob(),
      deliver: useDeliverGuildJob(),
      raise: useRaiseBuilding(),
      road: useLayRoad(),
    }), { wrapper })
    const h = () => hooks.result.current

    await run(() => h().join.mutateAsync(GuildCode.SCHOLARS))
    await run(() => h().leave.mutateAsync())
    await run(() => h().boost.mutateAsync({ steps: 2, city_id: 'c1' }))
    await run(() => h().post.mutateAsync({ city_id: 'c1' } as never))
    await run(() => h().take.mutateAsync({ job_id: 'j1', city_id: 'c1' }))
    await run(() => h().abandon.mutateAsync('j1'))
    await run(() => h().cancel.mutateAsync('j2'))
    await run(() => h().deliver.mutateAsync('j3'))
    await run(() => h().raise.mutateAsync({ city_id: 'c1' } as never))
    await run(() => h().road.mutateAsync({ city_id: 'c1' } as never))

    expect(spies.join).toHaveBeenCalledWith('tok', { guild_code: GuildCode.SCHOLARS })
    expect(spies.leave).toHaveBeenCalledWith('tok')
    expect(spies.boost).toHaveBeenCalledWith('tok', { steps: 2, city_id: 'c1' })
    expect(spies.take).toHaveBeenCalledWith('tok', { job_id: 'j1', city_id: 'c1' })
    expect(spies.abandon).toHaveBeenCalledWith('tok', { job_id: 'j1' })
    expect(spies.cancel).toHaveBeenCalledWith('tok', { job_id: 'j2' })
    expect(spies.deliver).toHaveBeenCalledWith('tok', { job_id: 'j3' })
    expect(vi.mocked(radioInfo).mock.calls.map(([ text ]) => text)).toEqual([
      'Bienvenue dans la guilde',
      'Vous avez quitté la guilde',
      'Élan renforcé',
      'Commande publiée',
      'Commande prise : l’échéance court',
      'Commande rendue',
      'Commande annulée, dépôt remboursé',
      'Commande livrée',
      'Bâtiment surélevé',
      'Route tracée',
    ])
  })

  it('builds the conversion and mapper messages from the answer, with fallbacks', async () => {
    vi.spyOn(client.guild, 'convert')
      .mockResolvedValueOnce(ok({ received: 12500 }) as never)
      .mockResolvedValueOnce(ok({}) as never)
    vi.spyOn(client.guild, 'mapper')
      .mockResolvedValueOnce(ok({ revealed: 3 }) as never)
      .mockResolvedValueOnce(ok({}) as never)
    const { wrapper } = createQueryWrapper()
    const hooks = renderHook(() => ({ convert: useConvertInHouse(), mapper: useMapperReveal() }), { wrapper })

    await run(() => hooks.result.current.convert.mutateAsync({ city_id: 'c1' } as never))
    await run(() => hooks.result.current.convert.mutateAsync({ city_id: 'c1' } as never))
    await run(() => hooks.result.current.mapper.mutateAsync({ city_id: 'c1' }))
    await run(() => hooks.result.current.mapper.mutateAsync({ city_id: 'c1' }))

    expect(vi.mocked(radioInfo).mock.calls.map(([ text ]) => text)).toEqual([
      'Conversion faite : 12\u202F500 reçus',
      'Conversion faite : 0 reçus',
      '3 site(s) révélé(s)',
      '0 site(s) révélé(s)',
    ])
  })

  it('translates a refused guild action and refreshes nothing', async () => {
    vi.spyOn(client.guild, 'boost').mockResolvedValue(nok(GuildError.BOOST_MAX) as never)
    const { wrapper, queryClient } = createQueryWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    const { result } = renderHook(() => useBuyGuildBoost(), { wrapper })
    await run(() => result.current.mutateAsync({ steps: 1, city_id: 'c1' }))

    expect(radioError).toHaveBeenCalledWith('L’élan est déjà à son maximum (10 crans)')
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('invalidates every guild view', () => {
    const { queryClient } = createQueryWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    invalidateGuild(queryClient)

    expect(invalidate).toHaveBeenCalledWith({ queryKey: [ 'guild' ] })
  })
})
