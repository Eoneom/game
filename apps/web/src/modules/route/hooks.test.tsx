import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RouteError } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { radioError, radioInfo } from '#ui/radio/store'
import { createQueryWrapper, nok, ok } from '../../test-utils/query'
import { settle, textsOf } from '../../test-utils/radio-mock'
import {
  useCreateRoute,
  useDeleteRoute,
  useListRoutes,
  usePauseRoute,
  useResumeRoute,
  useSetRouteRefusals,
  useUpdateRoute,
} from './hooks'

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('#ui/radio/store', async importOriginal => ({
  ...await importOriginal<typeof import('#ui/radio/store')>(),
  radioError: vi.fn(),
  radioInfo: vi.fn(),
}))

describe('route hooks', () => {
  beforeEach(() => {
    vi.mocked(radioError).mockClear()
    vi.mocked(radioInfo).mockClear()
  })
  afterEach(() => vi.restoreAllMocks())

  it('lists the routes', async () => {
    vi.spyOn(client.route, 'list').mockResolvedValue(ok({ routes: [ { id: 'r1' } ] }) as never)
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useListRoutes(), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual([ { id: 'r1' } ]))
  })

  it('creates, updates, pauses, resumes and deletes a route with the French confirmations', async () => {
    const create = vi.spyOn(client.route, 'create').mockResolvedValue(ok({ route: { id: 'r1' } }) as never)
    const update = vi.spyOn(client.route, 'update').mockResolvedValue(ok({ route: { id: 'r1' } }) as never)
    const pause = vi.spyOn(client.route, 'pause').mockResolvedValue(ok({ route: { id: 'r1' } }) as never)
    const resume = vi.spyOn(client.route, 'resume').mockResolvedValue(ok({ route: { id: 'r1' } }) as never)
    const remove = vi.spyOn(client.route, 'delete').mockResolvedValue(ok({ route_id: 'r1' }) as never)
    const { wrapper } = createQueryWrapper()
    const hooks = renderHook(() => ({
      create: useCreateRoute(),
      update: useUpdateRoute(),
      pause: usePauseRoute(),
      resume: useResumeRoute(),
      remove: useDeleteRoute(),
    }), { wrapper })
    const h = () => hooks.result.current
    const definition = { origin_id: 'c1', destination: { x: 1, y: 2 } } as never

    await act(() => h().create.mutateAsync(definition))
    await act(() => h().update.mutateAsync({ ...(definition as object), route_id: 'r1' } as never))
    await act(() => h().pause.mutateAsync('r1'))
    await act(() => h().resume.mutateAsync('r1'))
    await act(() => h().remove.mutateAsync('r1'))

    expect(create).toHaveBeenCalledWith('tok', definition)
    expect(update).toHaveBeenCalledWith('tok', { origin_id: 'c1', destination: { x: 1, y: 2 }, route_id: 'r1' })
    expect(pause).toHaveBeenCalledWith('tok', { route_id: 'r1' })
    expect(resume).toHaveBeenCalledWith('tok', { route_id: 'r1' })
    expect(remove).toHaveBeenCalledWith('tok', { route_id: 'r1' })
    expect(textsOf(vi.mocked(radioInfo))).toEqual([
      'Route créée : premier départ au prochain contrôle',
      'Route modifiée',
      'Route en pause',
      'Route reprise',
      'Route supprimée : ses transporteurs sont libérés',
    ])
  })

  it('saves the refused players and returns them', async () => {
    const setRefusals = vi.spyOn(client.route, 'setRefusals').mockResolvedValue(ok({ refused_player_ids: [ 'p2' ] }) as never)
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useSetRouteRefusals(), { wrapper })
    let saved: unknown
    await act(async () => {
      saved = await result.current.mutateAsync([ 'p2' ])
    })

    expect(setRefusals).toHaveBeenCalledWith('tok', { refused_player_ids: [ 'p2' ] })
    expect(saved).toEqual([ 'p2' ])
    expect(radioInfo).toHaveBeenCalledWith('Réglage des routes enregistré')
  })

  it('shows refusals on the INFO channel', async () => {
    vi.spyOn(client.route, 'create').mockResolvedValue(nok(RouteError.REFUSED) as never)
    vi.spyOn(client.route, 'setRefusals').mockResolvedValue(nok(RouteError.REFUSED) as never)
    const { wrapper } = createQueryWrapper()

    const hooks = renderHook(() => ({ create: useCreateRoute(), refusals: useSetRouteRefusals() }), { wrapper })
    await settle(() => hooks.result.current.create.mutateAsync({} as never))
    await settle(() => hooks.result.current.refusals.mutateAsync([]))

    expect(radioInfo).not.toHaveBeenCalled()
    expect(vi.mocked(radioError).mock.calls).toEqual([
      [ 'Le destinataire refuse vos routes', 'info' ],
      [ 'Le destinataire refuse vos routes', 'info' ],
    ])
  })
})
