import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { OnboardingDataResponse } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({ token: 'tok' as string | null }))

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: mocks.token }) }))

import { client } from '#helpers/api'
import { onboardingKeys, useCloseTutorial, useMarkDockSeen, useOnboarding } from '#onboarding/hooks'
import { createQueryWrapper, nok, ok } from '../../test-utils/query'
import { settle } from '../../test-utils/radio-mock'

const onboarding = {
  tutorial: { state: 'pending', step: 0 },
  dock: [
    { entry: 'map', seen: false },
    { entry: 'alliance', seen: false },
  ],
} as unknown as OnboardingDataResponse

describe('onboarding hooks (slice 066)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    mocks.token = 'tok'
  })

  it('reads the onboarding of the player', async () => {
    const overview = vi.spyOn(client.onboarding, 'overview').mockResolvedValue(ok(onboarding))
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useOnboarding(), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual(onboarding))
    expect(overview).toHaveBeenCalledWith('tok')
  })

  it('surfaces a refused or empty read as an error', async () => {
    vi.spyOn(client.onboarding, 'overview').mockResolvedValueOnce(nok('player:not-found')).mockResolvedValueOnce(ok())
    const first = renderHook(() => useOnboarding(), { wrapper: createQueryWrapper().wrapper })
    await waitFor(() => expect(first.result.current.error?.message).toBe('player:not-found'))

    const second = renderHook(() => useOnboarding(), { wrapper: createQueryWrapper().wrapper })
    await waitFor(() => expect(second.result.current.error?.message).toBe('no data'))
  })

  it('does not read without a session', () => {
    mocks.token = null
    const overview = vi.spyOn(client.onboarding, 'overview')

    const { result } = renderHook(() => useOnboarding(), { wrapper: createQueryWrapper().wrapper })

    expect(result.current.fetchStatus).toBe('idle')
    expect(overview).not.toHaveBeenCalled()
  })

  it('drops the « Nouveau » tag of a dock entry at once, before the server answers', async () => {
    let answer: (value: unknown) => void = () => undefined
    const seen = vi.spyOn(client.onboarding, 'seen').mockReturnValue(new Promise(resolve => {
      answer = resolve
    }) as never)
    const { queryClient, wrapper } = createQueryWrapper()
    queryClient.setQueryData(onboardingKeys.all, onboarding)
    const { result } = renderHook(() => useMarkDockSeen(), { wrapper })

    act(() => result.current.mutate('map' as never))

    await waitFor(() => expect(queryClient.getQueryData<OnboardingDataResponse>(onboardingKeys.all)?.dock).toEqual([
      { entry: 'map', seen: true },
      { entry: 'alliance', seen: false },
    ]))
    expect(seen).toHaveBeenCalledWith('tok', { entry: 'map' })
    await act(async () => answer(ok({})))
  })

  it('leaves an empty cache alone when marking an entry seen', async () => {
    vi.spyOn(client.onboarding, 'seen').mockResolvedValue(ok({}) as never)
    const { queryClient, wrapper } = createQueryWrapper()
    const { result } = renderHook(() => useMarkDockSeen(), { wrapper })

    await act(() => result.current.mutateAsync('map' as never))

    expect(queryClient.getQueryData(onboardingKeys.all)).toBeUndefined()
  })

  it('refuses to mark an entry seen without a session', async () => {
    mocks.token = null
    const seen = vi.spyOn(client.onboarding, 'seen')
    const { result } = renderHook(() => useMarkDockSeen(), { wrapper: createQueryWrapper().wrapper })

    await settle(() => result.current.mutateAsync('map' as never))

    expect(seen).not.toHaveBeenCalled()
    await waitFor(() => expect(result.current.error?.message).toBe('no token'))
  })

  it('stores the closed tutorial returned by the server', async () => {
    const closed = { state: 'skipped', step: 2 }
    const close = vi.spyOn(client.onboarding, 'closeTutorial').mockResolvedValue(ok({ tutorial: closed }) as never)
    const { queryClient, wrapper } = createQueryWrapper()
    queryClient.setQueryData(onboardingKeys.all, onboarding)
    const { result } = renderHook(() => useCloseTutorial(), { wrapper })

    await act(() => result.current.mutateAsync({ outcome: 'skipped' as never, step: 2 }))

    expect(close).toHaveBeenCalledWith('tok', { outcome: 'skipped', step: 2 })
    expect(queryClient.getQueryData<OnboardingDataResponse>(onboardingKeys.all)?.tutorial).toEqual(closed)
  })

  it('keeps the tutorial pending when closing it fails', async () => {
    vi.spyOn(client.onboarding, 'closeTutorial').mockResolvedValue(nok('onboarding:already-closed') as never)
    const { queryClient, wrapper } = createQueryWrapper()
    queryClient.setQueryData(onboardingKeys.all, onboarding)
    const { result } = renderHook(() => useCloseTutorial(), { wrapper })

    await settle(() => result.current.mutateAsync({ outcome: 'completed' as never, step: 5 }))

    expect(queryClient.getQueryData<OnboardingDataResponse>(onboardingKeys.all)?.tutorial).toEqual(onboarding.tutorial)
  })

  it('leaves an empty cache alone when the tutorial closes, and refuses without a session', async () => {
    vi.spyOn(client.onboarding, 'closeTutorial').mockResolvedValue(ok({ tutorial: { state: 'completed', step: 5 } }) as never)
    const { queryClient, wrapper } = createQueryWrapper()
    const { result } = renderHook(() => useCloseTutorial(), { wrapper })
    await act(() => result.current.mutateAsync({ outcome: 'completed' as never, step: 5 }))
    expect(queryClient.getQueryData(onboardingKeys.all)).toBeUndefined()

    mocks.token = null
    const anonymous = renderHook(() => useCloseTutorial(), { wrapper })
    await settle(() => anonymous.result.current.mutateAsync({ outcome: 'completed' as never, step: 5 }))
    await waitFor(() => expect(anonymous.result.current.error?.message).toBe('no token'))
  })
})
