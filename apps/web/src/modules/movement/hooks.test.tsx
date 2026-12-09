import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CombatStrategy, FieldPostError, MovementAction, TroopCode, TroopError } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { radioError, radioInfo } from '#ui/radio/store'
import { createQueryWrapper, nok, ok } from '../../test-utils/query'
import {
  useAdvancePost,
  useExtendPost,
  usePosts,
  useResumePost,
  useReturnPost,
  useSetPostAmbush,
} from './post/hooks'
import { useHaltMovement, useRedirectMovement } from './control/hooks'
import { useMovementEstimate } from './api/estimate'
import { troopKeys } from '#troop/hooks'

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

const troops = [ { code: TroopCode.EXPLORER, count: 2 } ]

describe('movement hooks', () => {
  beforeEach(() => {
    vi.mocked(radioError).mockClear()
    vi.mocked(radioInfo).mockClear()
  })
  afterEach(() => vi.restoreAllMocks())

  describe('field posts', () => {
    it('lists the posts', async () => {
      vi.spyOn(client.troop, 'listPosts').mockResolvedValue(ok({ posts: [ { id: 'p1' } ] }) as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => usePosts(), { wrapper })

      await waitFor(() => expect(result.current.data).toEqual([ { id: 'p1' } ]))
    })

    it('advances, returns, extends and resumes a post with the French confirmations', async () => {
      const advance = vi.spyOn(client.troop, 'advancePost').mockResolvedValue(ok({ movement_id: 'm1' }) as never)
      const back = vi.spyOn(client.troop, 'returnPost').mockResolvedValue(ok() as never)
      const extend = vi.spyOn(client.troop, 'extendPost').mockResolvedValue(ok({ post: { id: 'p1' } }) as never)
      const resume = vi.spyOn(client.troop, 'resumePost').mockResolvedValue(ok({ movement_id: 'm2' }) as never)
      const { wrapper } = createQueryWrapper()
      const hooks = renderHook(() => ({
        advance: useAdvancePost(),
        back: useReturnPost(),
        extend: useExtendPost(),
        resume: useResumePost(),
      }), { wrapper })

      let results: unknown[] = []
      await act(async () => {
        results = [
          await hooks.result.current.advance.mutateAsync({ post_id: 'p1', destination: { x: 5, y: 6 }, troops }),
          await hooks.result.current.back.mutateAsync({ post_id: 'p1', location_id: 'c1' }),
          await hooks.result.current.extend.mutateAsync({ post_id: 'p1' }),
          await hooks.result.current.resume.mutateAsync({ post_id: 'p1' }),
        ]
      })

      expect(results).toEqual([ 'm1', null, { id: 'p1' }, 'm2' ])
      expect(advance).toHaveBeenCalledWith('tok', { post_id: 'p1', destination: { x: 5, y: 6 }, troops })
      expect(back).toHaveBeenCalledWith('tok', { post_id: 'p1', location_id: 'c1' })
      expect(extend).toHaveBeenCalledWith('tok', { post_id: 'p1' })
      expect(resume).toHaveBeenCalledWith('tok', { post_id: 'p1' })
      expect(vi.mocked(radioInfo).mock.calls.map(([ text ]) => text)).toEqual([
        'Vos éclaireurs reprennent leur marche.',
        'Vos troupes quittent la case et rentrent.',
        'Vos troupes tiennent la case un jour de plus.',
        'Vos troupes reprennent leur ordre.',
      ])
    })

    it('answers null when a post action carries no data', async () => {
      vi.spyOn(client.troop, 'advancePost').mockResolvedValue(ok() as never)
      vi.spyOn(client.troop, 'extendPost').mockResolvedValue(ok() as never)
      vi.spyOn(client.troop, 'resumePost').mockResolvedValue(ok() as never)
      vi.spyOn(client.troop, 'setPostAmbush').mockResolvedValue(ok() as never)
      const { wrapper } = createQueryWrapper()
      const hooks = renderHook(() => ({
        advance: useAdvancePost(),
        extend: useExtendPost(),
        resume: useResumePost(),
        ambush: useSetPostAmbush(),
      }), { wrapper })

      let results: unknown[] = []
      await act(async () => {
        results = [
          await hooks.result.current.advance.mutateAsync({ post_id: 'p1', destination: { x: 5, y: 6 } }),
          await hooks.result.current.extend.mutateAsync({ post_id: 'p1' }),
          await hooks.result.current.resume.mutateAsync({ post_id: 'p1' }),
          await hooks.result.current.ambush.mutateAsync({ post_id: 'p1', enabled: false }),
        ]
      })

      expect(results).toEqual([ null, null, null, null ])
    })

    it('sets and lifts an ambush with the matching message', async () => {
      const ambush = vi.spyOn(client.troop, 'setPostAmbush')
        .mockResolvedValueOnce(ok({ post: { id: 'p1', stance: 'ambush' } }) as never)
        .mockResolvedValueOnce(ok({ post: { id: 'p1', stance: 'hold' } }) as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useSetPostAmbush(), { wrapper })
      await act(() => result.current.mutateAsync({ post_id: 'p1', enabled: true, combat_strategy: CombatStrategy.OPENING_STRIKE }))
      await act(() => result.current.mutateAsync({ post_id: 'p1', enabled: false }))

      expect(ambush).toHaveBeenNthCalledWith(1, 'tok', { post_id: 'p1', enabled: true, combat_strategy: CombatStrategy.OPENING_STRIKE })
      expect(vi.mocked(radioInfo).mock.calls.map(([ text ]) => text)).toEqual([
        'Vos troupes se cachent et guettent la case.',
        'Vos troupes lèvent l\'embuscade et tiennent la case.',
      ])
    })

    it('translates every refused post action', async () => {
      vi.spyOn(client.troop, 'advancePost').mockResolvedValue(nok(FieldPostError.SAME_CELL) as never)
      vi.spyOn(client.troop, 'returnPost').mockResolvedValue(nok(FieldPostError.INVALID_HOME) as never)
      vi.spyOn(client.troop, 'extendPost').mockResolvedValue(nok(FieldPostError.NOT_FOUND) as never)
      vi.spyOn(client.troop, 'resumePost').mockResolvedValue(nok(FieldPostError.NO_RESUME) as never)
      vi.spyOn(client.troop, 'setPostAmbush').mockResolvedValue(nok(FieldPostError.INTERCEPT_PENDING) as never)
      const { wrapper } = createQueryWrapper()
      const hooks = renderHook(() => ({
        advance: useAdvancePost(),
        back: useReturnPost(),
        extend: useExtendPost(),
        resume: useResumePost(),
        ambush: useSetPostAmbush(),
      }), { wrapper })
      const h = () => hooks.result.current

      await settle(() => h().advance.mutateAsync({ post_id: 'p1', destination: { x: 1, y: 1 } }))
      await settle(() => h().back.mutateAsync({ post_id: 'p1' }))
      await settle(() => h().extend.mutateAsync({ post_id: 'p1' }))
      await settle(() => h().resume.mutateAsync({ post_id: 'p1' }))
      await settle(() => h().ambush.mutateAsync({ post_id: 'p1', enabled: true }))

      expect(radioInfo).not.toHaveBeenCalled()
      expect(vi.mocked(radioError).mock.calls.map(([ text ]) => text)).toEqual([
        'Vos troupes sont déjà sur cette case',
        'Choisissez une de vos villes ou un de vos avant-postes',
        'Ce poste n\'existe plus.',
        'Aucun ordre à reprendre.',
        'Ces troupes attendent une interception.',
      ])
    })
  })

  describe('movement control', () => {
    it('halts a movement on a post or into a garrison, naming the cell', async () => {
      const halt = vi.spyOn(client.troop, 'haltMovement')
        .mockResolvedValueOnce(ok({ joined: 'post', coordinates: { x: 3, y: -4 } }) as never)
        .mockResolvedValueOnce(ok({ joined: 'garrison', coordinates: { x: 7, y: 8 } }) as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useHaltMovement(), { wrapper })
      await act(() => result.current.mutateAsync({ movement_id: 'm1' }))
      await act(() => result.current.mutateAsync({ movement_id: 'm1' }))

      expect(halt).toHaveBeenCalledWith('tok', { movement_id: 'm1' })
      const messages = vi.mocked(radioInfo).mock.calls.map(([ text ]) => text)
      expect(messages[0]).toMatch(/^Vos troupes font halte en .*3.*-4.*\.$/)
      expect(messages[1]).toMatch(/^Vos troupes rejoignent la garnison en .*7.*8.*\.$/)
    })

    it('adds the blocking reason to a refused halt', async () => {
      vi.spyOn(client.troop, 'haltMovement').mockResolvedValue({
        status: 'nok',
        error_code: TroopError.MOVEMENT_CONTROL_NOT_ALLOWED,
        detail: 'in_battle',
      } as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useHaltMovement(), { wrapper })
      await settle(() => result.current.mutateAsync({ movement_id: 'm1' }))

      expect(radioError).toHaveBeenCalledWith('Ce mouvement ne peut pas être modifié ni arrêté. (Bataille en cours)')
    })

    it('fails a halt answered without data with the generic message', async () => {
      vi.spyOn(client.troop, 'haltMovement').mockResolvedValue(ok() as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useHaltMovement(), { wrapper })
      await settle(() => result.current.mutateAsync({ movement_id: 'm1' }))

      expect(radioError).toHaveBeenCalledWith('Une erreur est survenue')
    })

    it('says « too late » when a halt or a redirection meets the arrival', async () => {
      vi.spyOn(client.troop, 'haltMovement').mockResolvedValue(nok(TroopError.MOVEMENT_NOT_FOUND) as never)
      vi.spyOn(client.troop, 'redirectMovement').mockResolvedValue(nok(TroopError.MOVEMENT_NOT_FOUND) as never)
      const getMovement = vi.spyOn(client.troop, 'getMovement')
      const { queryClient, wrapper } = createQueryWrapper()
      queryClient.setQueryData(troopKeys.movement('m1'), { action: MovementAction.EXPLORE })
      queryClient.setQueryData(troopKeys.movement('m2'), { action: MovementAction.EXPLORE })

      const { result } = renderHook(() => ({ halt: useHaltMovement(), redirect: useRedirectMovement() }), { wrapper })
      await settle(() => result.current.halt.mutateAsync({ movement_id: 'm1' }))
      await settle(() => result.current.redirect.mutateAsync({ movement_id: 'm2', destination: { x: 2, y: 2 } }))

      // Both movements are known to have ended at once: the wizard and the detail panel say so, without a new read.
      expect(queryClient.getQueryData(troopKeys.movement('m1'))).toBeNull()
      expect(queryClient.getQueryData(troopKeys.movement('m2'))).toBeNull()
      expect(getMovement).not.toHaveBeenCalled()

      expect(vi.mocked(radioError).mock.calls).toEqual([
        [ 'Trop tard : ce mouvement est déjà arrivé.' ],
        [ 'Trop tard : ce mouvement est déjà arrivé.' ],
      ])
    })

    it('redirects a movement with the new order', async () => {
      const redirect = vi.spyOn(client.troop, 'redirectMovement').mockResolvedValue(ok({ movement_id: 'm1' }) as never)
      const { wrapper } = createQueryWrapper()
      const params = { movement_id: 'm1', destination: { x: 2, y: 2 }, action: MovementAction.ATTACK, combat_strategy: CombatStrategy.BALANCED }

      const { result } = renderHook(() => useRedirectMovement(), { wrapper })
      await act(() => result.current.mutateAsync(params))

      expect(redirect).toHaveBeenCalledWith('tok', params)
      expect(radioInfo).toHaveBeenCalledWith('Nouvel ordre transmis : vos troupes se regroupent puis repartent.')
    })

    it('explains a refused redirection without a known reason', async () => {
      vi.spyOn(client.troop, 'redirectMovement').mockResolvedValue({
        status: 'nok',
        error_code: TroopError.MOVEMENT_REDIRECT_SAME_CELL,
        detail: 'unknown-reason',
      } as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useRedirectMovement(), { wrapper })
      await settle(() => result.current.mutateAsync({ movement_id: 'm1' }))

      expect(radioError).toHaveBeenCalledWith('Choisissez une autre case, ou faites halte ici.')
    })

    it('fails a redirection answered without data', async () => {
      vi.spyOn(client.troop, 'redirectMovement').mockResolvedValue(ok() as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useRedirectMovement(), { wrapper })
      await settle(() => result.current.mutateAsync({ movement_id: 'm1' }))

      expect(radioInfo).not.toHaveBeenCalled()
      expect(radioError).toHaveBeenCalledWith('Une erreur est survenue')
    })
  })

  describe('travel estimate', () => {
    it('estimates once the troops are chosen, sending only the actions the server needs', async () => {
      const estimate = vi.spyOn(client.troop, 'estimateMovement').mockResolvedValue(ok({ duration: 120 }) as never)
      const { wrapper } = createQueryWrapper()

      const { result, rerender } = renderHook(({ input }) => useMovementEstimate(input), {
        wrapper,
        initialProps: {
          input: { origin: { x: 0, y: 0 }, destination: { x: 1, y: 1 }, troops: [] as typeof troops, action: MovementAction.ATTACK },
        },
      })
      await new Promise(resolve => setTimeout(resolve, 350))
      expect(estimate).not.toHaveBeenCalled()

      rerender({ input: { origin: { x: 0, y: 0 }, destination: { x: 1, y: 1 }, troops, action: MovementAction.ATTACK } })
      await waitFor(() => expect(result.current.data).toEqual({ duration: 120 }))
      expect(estimate).toHaveBeenCalledWith('tok', {
        origin: { x: 0, y: 0 },
        destination: { x: 1, y: 1 },
        troop_codes: [ TroopCode.EXPLORER ],
        troops,
        resources: undefined,
      })
    })

    it('sends a collect action, the movement being modified and the hunted movement', async () => {
      const estimate = vi.spyOn(client.troop, 'estimateMovement').mockResolvedValue(ok({ duration: 30 }) as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useMovementEstimate({
        origin: { x: 0, y: 0 },
        troops,
        action: MovementAction.INTERCEPT,
        movement_id: 'm1',
        target_movement_id: 'm2',
      }), { wrapper })

      await waitFor(() => expect(result.current.data).toEqual({ duration: 30 }))
      expect(estimate).toHaveBeenCalledWith('tok', expect.objectContaining({
        action: MovementAction.INTERCEPT,
        movement_id: 'm1',
        target_movement_id: 'm2',
      }))
    })

    it('treats a « Modifier » estimate refused as not found as the end of the movement', async () => {
      vi.spyOn(client.troop, 'estimateMovement').mockResolvedValue(nok(TroopError.MOVEMENT_NOT_FOUND) as never)
      const { queryClient, wrapper } = createQueryWrapper()
      queryClient.setQueryData(troopKeys.movement('m1'), { action: MovementAction.EXPLORE })

      const { result } = renderHook(() => useMovementEstimate({ origin: { x: 0, y: 0 }, destination: { x: 9, y: 9 }, troops, movement_id: 'm1' }), { wrapper })

      await waitFor(() => expect(result.current.isSuccess).toBe(true))
      expect(result.current.data).toBeNull()
      expect(queryClient.getQueryData(troopKeys.movement('m1'))).toBeNull()
    })

    it('keeps a not-found estimate an error outside « Modifier »', async () => {
      vi.spyOn(client.troop, 'estimateMovement').mockResolvedValue(nok(TroopError.MOVEMENT_NOT_FOUND) as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useMovementEstimate({ origin: { x: 0, y: 0 }, destination: { x: 9, y: 9 }, troops }), { wrapper })

      await waitFor(() => expect(result.current.error?.message).toBe(TroopError.MOVEMENT_NOT_FOUND))
    })

    it('reports a refused estimate as an error', async () => {
      vi.spyOn(client.troop, 'estimateMovement').mockResolvedValue(nok(TroopError.MOVEMENT_UNREACHABLE) as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useMovementEstimate({ origin: { x: 0, y: 0 }, destination: { x: 9, y: 9 }, troops }), { wrapper })

      await waitFor(() => expect(result.current.error?.message).toBe(TroopError.MOVEMENT_UNREACHABLE))
    })

    it('does nothing without input', async () => {
      const estimate = vi.spyOn(client.troop, 'estimateMovement')
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useMovementEstimate(null), { wrapper })

      expect(result.current.fetchStatus).toBe('idle')
      expect(estimate).not.toHaveBeenCalled()
    })
  })
})
