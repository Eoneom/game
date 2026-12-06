import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FactionCode } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({
  token: null as string | null,
  setToken: vi.fn(),
  connect: vi.fn(),
  register: vi.fn(),
}))

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: mocks.token, setToken: mocks.setToken }) }))
vi.mock('#helpers/websocket', () => ({ wsClient: { connect: mocks.connect, disconnect: vi.fn() } }))
vi.mock('#auth/realtime', () => ({ registerRealtimeListeners: mocks.register }))
vi.mock('#ui/radio/store', async importOriginal => ({
  ...await importOriginal<typeof import('#ui/radio/store')>(),
  radioError: vi.fn(),
}))

import { client } from '#helpers/api'
import { radioError } from '#ui/radio/store'
import { SESSION_CLEARED_EVENT } from '#auth/session'
import { useClearInvalidSession, useInitStoredToken, useLogin, useLogout, useSignup } from '#auth/hooks'
import { createQueryWrapper, nok, ok } from '../../test-utils/query'
import { settle, textsOf } from '../../test-utils/radio-mock'

const sessionCleared = () => {
  const listener = vi.fn()
  window.addEventListener(SESSION_CLEARED_EVENT, listener)
  return listener
}

describe('auth hooks', () => {
  beforeEach(() => {
    mocks.token = null
    window.localStorage.setItem('token', 'stored')
  })

  afterEach(() => {
    vi.restoreAllMocks()
    mocks.setToken.mockReset()
    mocks.connect.mockReset()
    mocks.register.mockReset()
    vi.mocked(radioError).mockClear()
    window.localStorage.clear()
  })

  it('connects anyway when the realtime chunk fails, and loads it again at the next session', async () => {
    mocks.register.mockImplementationOnce(() => {
      throw new Error('chunk missing')
    })
    vi.spyOn(client.player, 'login').mockResolvedValue(ok({ token: 'tok-1' }))
    const { wrapper } = createQueryWrapper()
    const { result } = renderHook(() => useLogin(), { wrapper })

    await act(() => result.current.mutateAsync({ playerName: 'Joueur', password: 'secret' }))

    expect(mocks.setToken).toHaveBeenCalledWith('tok-1')
    await waitFor(() => expect(mocks.connect).toHaveBeenCalledWith('tok-1'))

    await act(() => result.current.mutateAsync({ playerName: 'Joueur', password: 'secret' }))
    await waitFor(() => expect(mocks.connect).toHaveBeenCalledTimes(2))
    expect(mocks.register).toHaveBeenCalledTimes(2)
  })

  it('reports a login answer without token', async () => {
    vi.spyOn(client.player, 'login').mockResolvedValue(ok({}) as never)
    const { wrapper } = createQueryWrapper()
    const { result } = renderHook(() => useLogin(), { wrapper })

    await settle(() => result.current.mutateAsync({ playerName: 'Joueur', password: 'secret' }))

    expect(mocks.setToken).not.toHaveBeenCalled()
    expect(radioError).toHaveBeenCalledTimes(1)
  })

  it('signs up, then logs in with the same name and password', async () => {
    const signup = vi.spyOn(client.player, 'signup').mockResolvedValue(ok({}) as never)
    const login = vi.spyOn(client.player, 'login').mockResolvedValue(ok({ token: 'tok-2' }))
    const { wrapper } = createQueryWrapper()
    const { result } = renderHook(() => useSignup(), { wrapper })

    await act(() => result.current.mutateAsync({ playerName: 'Joueur', cityName: 'Ville', factionCode: FactionCode.THE_CONFEDERATION, password: 'secret' }))

    expect(signup).toHaveBeenCalledWith({ player_name: 'Joueur', city_name: 'Ville', faction_code: FactionCode.THE_CONFEDERATION, password: 'secret' })
    expect(login).toHaveBeenCalledWith({ player_name: 'Joueur', password: 'secret' })
    expect(mocks.setToken).toHaveBeenCalledWith('tok-2')
  })

  it('shows a refused signup on the radio and does not log in', async () => {
    vi.spyOn(client.player, 'signup').mockResolvedValue(nok('player:name-taken') as never)
    const login = vi.spyOn(client.player, 'login')
    const { wrapper } = createQueryWrapper()
    const { result } = renderHook(() => useSignup(), { wrapper })

    await settle(() => result.current.mutateAsync({ playerName: 'Joueur', cityName: 'Ville', factionCode: FactionCode.THE_CONFEDERATION, password: 'secret' }))

    expect(login).not.toHaveBeenCalled()
    expect(radioError).toHaveBeenCalledTimes(1)
  })

  it('logs out and clears the session', async () => {
    mocks.token = 'tok'
    const logout = vi.spyOn(client.player, 'logout').mockResolvedValue(ok() as never)
    const cleared = sessionCleared()
    const { wrapper } = createQueryWrapper()
    const { result } = renderHook(() => useLogout(), { wrapper })

    await act(() => result.current.mutateAsync())

    expect(logout).toHaveBeenCalledWith('tok')
    expect(window.localStorage.getItem('token')).toBeNull()
    expect(cleared).toHaveBeenCalled()
  })

  it('clears the session without calling the server when there is no token', async () => {
    const logout = vi.spyOn(client.player, 'logout')
    const { wrapper } = createQueryWrapper()
    const { result } = renderHook(() => useLogout(), { wrapper })

    await act(() => result.current.mutateAsync())

    expect(logout).not.toHaveBeenCalled()
    expect(window.localStorage.getItem('token')).toBeNull()
  })

  it('clears the session when the server no longer knows it', async () => {
    mocks.token = 'tok'
    vi.spyOn(client.player, 'logout').mockResolvedValue(nok('token:not-found') as never)
    const { wrapper } = createQueryWrapper()
    const { result } = renderHook(() => useLogout(), { wrapper })

    await settle(() => result.current.mutateAsync())

    expect(window.localStorage.getItem('token')).toBeNull()
    expect(radioError).not.toHaveBeenCalled()
  })

  it('keeps the session and shows any other logout error', async () => {
    mocks.token = 'tok'
    vi.spyOn(client.player, 'logout').mockResolvedValue(nok('request:invalid') as never)
    const { wrapper } = createQueryWrapper()
    const { result } = renderHook(() => useLogout(), { wrapper })

    await settle(() => result.current.mutateAsync())

    expect(window.localStorage.getItem('token')).toBe('stored')
    expect(textsOf(vi.mocked(radioError))).toHaveLength(1)
  })

  it('connects the socket of a stored session once, at mount', async () => {
    mocks.token = 'stored'
    const { rerender } = renderHook(() => useInitStoredToken())
    rerender()

    await waitFor(() => expect(mocks.connect).toHaveBeenCalledWith('stored'))
    expect(mocks.connect).toHaveBeenCalledTimes(1)
  })

  it('does not connect without a stored session', async () => {
    renderHook(() => useInitStoredToken())
    await Promise.resolve()

    expect(mocks.connect).not.toHaveBeenCalled()
  })

  it('clears the session on an invalid-session error only', () => {
    const { rerender } = renderHook(({ error }) => useClearInvalidSession(error), { initialProps: { error: null as Error | null } })
    rerender({ error: new Error('request:invalid') })
    expect(window.localStorage.getItem('token')).toBe('stored')

    rerender({ error: new Error('player:not-found') })
    expect(window.localStorage.getItem('token')).toBeNull()
  })
})
