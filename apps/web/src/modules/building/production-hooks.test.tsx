import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BuildingCode,
  BuildingError,
  CombatStrategy,
  DefenseCode,
  DefenseError,
  OutpostError,
  TechnologyCode,
  TechnologyError,
  TroopCode,
} from '@eoneom/api-client'

import { client } from '#helpers/api'
import { radioError, radioInfo } from '#ui/radio/store'
import { createQueryWrapper, nok, ok } from '../../test-utils/query'
import {
  buildingKeys,
  useCancelBuildingUpgrade,
  useCancelQueuedBuildingUpgrade,
  useGetBuilding,
  useListBuildings,
  useReorderBuildingQueue,
  useUpgradeBuilding,
} from '#building/hooks'
import {
  defenseKeys,
  useBuildDefense,
  useCancelDefenseBuild,
  useCancelQueuedDefenseBuild,
  useCityDefenses,
  useReorderDefenseQueue,
} from '#defense/hooks'
import {
  technologyKeys,
  useCancelQueuedTechnologyResearch,
  useCancelTechnology,
  useGetTechnology,
  useListTechnologies,
  useReorderTechnologyQueue,
  useResearchTechnology,
} from '#technology/hooks'
import {
  outpostKeys,
  useAbandonOutpost,
  useGetOutpost,
  useListOutposts,
  useSetOutpostCombatStrategy,
  useSetOutpostPermanent,
} from '#outpost/hooks'
import { troopKeys, useReorderTroopRecruitQueue } from '#troop/hooks'

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('#ui/radio/store', async importOriginal => ({
  ...await importOriginal<typeof import('#ui/radio/store')>(),
  radioError: vi.fn(),
  radioInfo: vi.fn(),
}))

/** Runs a mutation and swallows its rejection: the hooks report errors through the radio. */
const settle = async (run: () => Promise<unknown>) => {
  await act(async () => {
    await run().catch(() => undefined)
  })
}

const scheduled = (id: string, start_at: number, duration_seconds: number) => ({
  id,
  start_at,
  finish_at: start_at + duration_seconds * 1000,
  duration_seconds,
})

describe('production hooks (buildings, defenses, research, outposts)', () => {
  beforeEach(() => {
    vi.mocked(radioError).mockClear()
    vi.mocked(radioInfo).mockClear()
  })
  afterEach(() => vi.restoreAllMocks())

  describe('buildings', () => {
    it('lists the city buildings and reads one building', async () => {
      const list = vi.spyOn(client.building, 'list').mockResolvedValue(ok({ buildings: [ { code: 'b' } ], upgrade_queue: [] }) as never)
      const get = vi.spyOn(client.building, 'get').mockResolvedValue(ok({ code: BuildingCode.MUSHROOM_FARM }) as never)
      const { wrapper } = createQueryWrapper()

      const all = renderHook(() => useListBuildings('c1'), { wrapper })
      const one = renderHook(() => useGetBuilding('c1', BuildingCode.MUSHROOM_FARM), { wrapper })

      await waitFor(() => expect(all.result.current.data?.buildings).toHaveLength(1))
      await waitFor(() => expect(one.result.current.data).toEqual({ code: BuildingCode.MUSHROOM_FARM }))
      expect(list).toHaveBeenCalledWith('tok', { city_id: 'c1' })
      expect(get).toHaveBeenCalledWith('tok', { city_id: 'c1', building_code: BuildingCode.MUSHROOM_FARM })
    })

    it('fails the list on an empty answer', async () => {
      vi.spyOn(client.building, 'list').mockResolvedValue(ok() as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useListBuildings('c1'), { wrapper })

      await waitFor(() => expect(result.current.error?.message).toBe('empty response'))
    })

    it('upgrades a building of the city and refreshes its detail', async () => {
      const upgrade = vi.spyOn(client.building, 'upgrade').mockResolvedValue(ok() as never)
      const { wrapper, queryClient } = createQueryWrapper()
      const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

      const { result } = renderHook(() => useUpgradeBuilding('c1'), { wrapper })
      await act(() => result.current.mutateAsync(BuildingCode.MUSHROOM_FARM))

      expect(upgrade).toHaveBeenCalledWith('tok', { city_id: 'c1', building_code: BuildingCode.MUSHROOM_FARM })
      expect(invalidate).toHaveBeenCalledWith({ queryKey: buildingKeys.detail('c1', BuildingCode.MUSHROOM_FARM) })
    })

    it('shows why an upgrade or a cancel is refused', async () => {
      vi.spyOn(client.building, 'upgrade').mockResolvedValue(nok(BuildingError.QUEUE_FULL) as never)
      const cancel = vi.spyOn(client.building, 'cancel').mockResolvedValue(nok(BuildingError.NOT_IN_PROGRESS) as never)
      const cancelQueued = vi.spyOn(client.building, 'cancelQueued').mockResolvedValue(ok() as never)
      const { wrapper } = createQueryWrapper()

      const upgrade = renderHook(() => useUpgradeBuilding('c1'), { wrapper })
      const current = renderHook(() => useCancelBuildingUpgrade('c1'), { wrapper })
      const queued = renderHook(() => useCancelQueuedBuildingUpgrade('c1'), { wrapper })
      await settle(() => upgrade.result.current.mutateAsync(BuildingCode.MUSHROOM_FARM))
      await settle(() => current.result.current.mutateAsync())
      await settle(() => queued.result.current.mutateAsync('q2'))

      expect(radioError).toHaveBeenCalledWith('La file de construction est pleine')
      expect(radioError).toHaveBeenCalledWith('Aucune construction en cours')
      expect(cancel).toHaveBeenCalledWith('tok', { city_id: 'c1' })
      expect(cancelQueued).toHaveBeenCalledWith('tok', { city_id: 'c1', queue_item_id: 'q2' })
    })

    it('reorders the waiting upgrades and chains their times again', async () => {
      const reorder = vi.spyOn(client.building, 'reorderQueue').mockResolvedValue(ok() as never)
      const { wrapper, queryClient } = createQueryWrapper()
      queryClient.setQueryData(buildingKeys.list('c1'), {
        buildings: [],
        upgrade_queue: [ scheduled('a', 1_000, 10), scheduled('b', 11_000, 5) ],
      })

      const { result } = renderHook(() => useReorderBuildingQueue('c1'), { wrapper })
      await act(() => result.current.mutateAsync([ 'b', 'a' ]))

      expect(reorder).toHaveBeenCalledWith('tok', { city_id: 'c1', queue_item_ids: [ 'b', 'a' ] })
      const data = queryClient.getQueryData<{ upgrade_queue: ReturnType<typeof scheduled>[] }>(buildingKeys.list('c1'))
      expect(data?.upgrade_queue).toEqual([ scheduled('b', 1_000, 5), scheduled('a', 6_000, 10) ])
    })
  })

  describe('defenses', () => {
    it('lists the city defenses', async () => {
      const list = vi.spyOn(client.defense, 'list').mockResolvedValue(ok({ defenses: [] }) as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useCityDefenses('c1'), { wrapper })

      await waitFor(() => expect(result.current.data).toEqual({ defenses: [] }))
      expect(list).toHaveBeenCalledWith('tok', { city_id: 'c1' })
    })

    it('builds a defense batch with its code and count', async () => {
      const build = vi.spyOn(client.defense, 'build').mockResolvedValue(ok() as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useBuildDefense('c1'), { wrapper })
      await act(() => result.current.mutateAsync({ code: DefenseCode.TURRET, count: 4 }))

      expect(build).toHaveBeenCalledWith('tok', { city_id: 'c1', defense_code: DefenseCode.TURRET, count: 4 })
      expect(radioError).not.toHaveBeenCalled()
    })

    it('shows the capacity refusal and the cancel refusals in French', async () => {
      vi.spyOn(client.defense, 'build').mockResolvedValue(nok(DefenseError.CAPACITY_EXCEEDED) as never)
      vi.spyOn(client.defense, 'cancel').mockResolvedValue(nok(DefenseError.NOT_IN_PROGRESS) as never)
      const cancelQueued = vi.spyOn(client.defense, 'cancelQueued').mockResolvedValue(nok(DefenseError.QUEUE_ITEM_NOT_FOUND) as never)
      const { wrapper } = createQueryWrapper()

      const build = renderHook(() => useBuildDefense('c1'), { wrapper })
      const cancel = renderHook(() => useCancelDefenseBuild('c1'), { wrapper })
      const queued = renderHook(() => useCancelQueuedDefenseBuild('c1'), { wrapper })
      await settle(() => build.result.current.mutateAsync({ code: DefenseCode.TURRET, count: 400 }))
      await settle(() => cancel.result.current.mutateAsync())
      await settle(() => queued.result.current.mutateAsync('d2'))

      expect(radioError).toHaveBeenCalledWith('Capacité de défense de l\'enceinte dépassée')
      expect(radioError).toHaveBeenCalledWith('Aucune fortification en cours')
      expect(radioError).toHaveBeenCalledWith('Élément de file de fortification introuvable')
      expect(cancelQueued).toHaveBeenCalledWith('tok', { city_id: 'c1', queue_item_id: 'd2' })
    })

    it('cancels successfully without an alert', async () => {
      vi.spyOn(client.defense, 'cancel').mockResolvedValue(ok() as never)
      vi.spyOn(client.defense, 'cancelQueued').mockResolvedValue(ok() as never)
      const { wrapper } = createQueryWrapper()

      const cancel = renderHook(() => useCancelDefenseBuild('c1'), { wrapper })
      const queued = renderHook(() => useCancelQueuedDefenseBuild('c1'), { wrapper })
      await act(() => cancel.result.current.mutateAsync())
      await act(() => queued.result.current.mutateAsync('d2'))

      expect(radioError).not.toHaveBeenCalled()
    })

    it('reorders the waiting fortification batches', async () => {
      const reorder = vi.spyOn(client.defense, 'reorderQueue').mockResolvedValue(ok() as never)
      const { wrapper, queryClient } = createQueryWrapper()
      queryClient.setQueryData(defenseKeys.list('c1'), { build_queue: [ { id: 'a' }, { id: 'b' } ] })

      const { result } = renderHook(() => useReorderDefenseQueue('c1'), { wrapper })
      await act(() => result.current.mutateAsync([ 'b', 'a' ]))

      expect(reorder).toHaveBeenCalledWith('tok', { city_id: 'c1', queue_item_ids: [ 'b', 'a' ] })
      expect(queryClient.getQueryData(defenseKeys.list('c1'))).toEqual({ build_queue: [ { id: 'b' }, { id: 'a' } ] })
    })
  })

  describe('research', () => {
    it('lists the technologies priced for a city and reads one', async () => {
      const list = vi.spyOn(client.technology, 'list').mockResolvedValue(ok({ technologies: [] }) as never)
      const get = vi.spyOn(client.technology, 'get').mockResolvedValue(ok({ code: TechnologyCode.ARCHITECTURE }) as never)
      const { wrapper } = createQueryWrapper()

      const all = renderHook(() => useListTechnologies({ cityId: 'c1' }), { wrapper })
      const one = renderHook(() => useGetTechnology('c1', TechnologyCode.ARCHITECTURE), { wrapper })

      await waitFor(() => expect(all.result.current.data).toEqual({ technologies: [] }))
      await waitFor(() => expect(one.result.current.data).toEqual({ code: TechnologyCode.ARCHITECTURE }))
      expect(list).toHaveBeenCalledWith('tok', { city_id: 'c1' })
      expect(get).toHaveBeenCalledWith('tok', { city_id: 'c1', technology_code: TechnologyCode.ARCHITECTURE })
      expect(technologyKeys.list()).toEqual([ 'technologies' ])
    })

    it('researches from the city lab and refreshes the technology', async () => {
      const research = vi.spyOn(client.technology, 'research').mockResolvedValue(ok() as never)
      const { wrapper, queryClient } = createQueryWrapper()
      const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

      const { result } = renderHook(() => useResearchTechnology('c1'), { wrapper })
      await act(() => result.current.mutateAsync(TechnologyCode.ARCHITECTURE))

      expect(research).toHaveBeenCalledWith('tok', { city_id: 'c1', technology_code: TechnologyCode.ARCHITECTURE })
      expect(invalidate).toHaveBeenCalledWith({ queryKey: technologyKeys.detail('c1', TechnologyCode.ARCHITECTURE) })
    })

    it('shows research refusals in French', async () => {
      vi.spyOn(client.technology, 'research').mockResolvedValue(nok(TechnologyError.ALREADY_IN_PROGRESS) as never)
      vi.spyOn(client.technology, 'cancel').mockResolvedValue(nok(TechnologyError.NOT_IN_PROGRESS) as never)
      const cancelQueued = vi.spyOn(client.technology, 'cancelQueued').mockResolvedValue(nok(TechnologyError.QUEUE_ITEM_NOT_FOUND) as never)
      const { wrapper } = createQueryWrapper()

      const research = renderHook(() => useResearchTechnology('c1'), { wrapper })
      const cancel = renderHook(() => useCancelTechnology(), { wrapper })
      const queued = renderHook(() => useCancelQueuedTechnologyResearch(), { wrapper })
      await settle(() => research.result.current.mutateAsync(TechnologyCode.ARCHITECTURE))
      await settle(() => cancel.result.current.mutateAsync())
      await settle(() => queued.result.current.mutateAsync('r2'))

      expect(radioError).toHaveBeenCalledWith('Une recherche est déjà en cours')
      expect(radioError).toHaveBeenCalledWith('Aucune recherche en cours')
      expect(radioError).toHaveBeenCalledWith('Élément de file de recherche introuvable')
      expect(cancelQueued).toHaveBeenCalledWith('tok', { queue_item_id: 'r2' })
    })

    it('cancels the current research and a queued one', async () => {
      vi.spyOn(client.technology, 'cancel').mockResolvedValue(ok() as never)
      vi.spyOn(client.technology, 'cancelQueued').mockResolvedValue(ok() as never)
      const { wrapper } = createQueryWrapper()

      const cancel = renderHook(() => useCancelTechnology(), { wrapper })
      const queued = renderHook(() => useCancelQueuedTechnologyResearch(), { wrapper })
      await act(() => cancel.result.current.mutateAsync())
      await act(() => queued.result.current.mutateAsync('r2'))

      expect(radioError).not.toHaveBeenCalled()
    })

    it('reorders the player-wide research queue in every cached list, leaving lists without a queue alone', async () => {
      vi.spyOn(client.technology, 'reorderQueue').mockResolvedValue(ok() as never)
      const { wrapper, queryClient } = createQueryWrapper()
      queryClient.setQueryData(technologyKeys.list('c1'), {
        research_queue: [ scheduled('a', 0, 10), scheduled('b', 10_000, 20) ],
      })
      queryClient.setQueryData(technologyKeys.list(), { technologies: [] })

      const { result } = renderHook(() => useReorderTechnologyQueue(), { wrapper })
      await act(() => result.current.mutateAsync([ 'b', 'a' ]))

      expect(queryClient.getQueryData(technologyKeys.list('c1'))).toEqual({
        research_queue: [ scheduled('b', 0, 20), scheduled('a', 20_000, 10) ],
      })
      expect(queryClient.getQueryData(technologyKeys.list())).toEqual({ technologies: [] })
    })
  })

  describe('recruitment queue', () => {
    it('reorders the waiting recruitment batches of the city', async () => {
      const reorder = vi.spyOn(client.troop, 'reorderQueue').mockResolvedValue(ok() as never)
      const { wrapper, queryClient } = createQueryWrapper()
      queryClient.setQueryData(troopKeys.cityList('c1'), {
        troops: [ { code: TroopCode.EXPLORER } ],
        recruit_queue: [ { id: 'a' }, { id: 'b' } ],
      })

      const { result } = renderHook(() => useReorderTroopRecruitQueue('c1'), { wrapper })
      await act(() => result.current.mutateAsync([ 'b', 'a' ]))

      expect(reorder).toHaveBeenCalledWith('tok', { city_id: 'c1', queue_item_ids: [ 'b', 'a' ] })
      expect(queryClient.getQueryData(troopKeys.cityList('c1'))).toEqual({
        troops: [ { code: TroopCode.EXPLORER } ],
        recruit_queue: [ { id: 'b' }, { id: 'a' } ],
      })
    })
  })

  describe('outposts', () => {
    it('lists the outposts with their limit and reads one outpost', async () => {
      vi.spyOn(client.outpost, 'list').mockResolvedValue(ok({ outposts: [ { id: 'p1' } ], count_limit: 3, extra: true }) as never)
      const get = vi.spyOn(client.outpost, 'get').mockResolvedValue(ok({ id: 'p1' }) as never)
      const { wrapper } = createQueryWrapper()

      const all = renderHook(() => useListOutposts(), { wrapper })
      const one = renderHook(() => useGetOutpost('p1'), { wrapper })

      await waitFor(() => expect(all.result.current.data).toEqual({ outposts: [ { id: 'p1' } ], count_limit: 3 }))
      await waitFor(() => expect(one.result.current.data).toEqual({ id: 'p1' }))
      expect(get).toHaveBeenCalledWith('tok', { outpost_id: 'p1' })
    })

    it('fails the outpost read without data', async () => {
      vi.spyOn(client.outpost, 'get').mockResolvedValue(ok() as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useGetOutpost('p1'), { wrapper })

      await waitFor(() => expect(result.current.error?.message).toBe('data not found'))
    })

    it('makes an outpost permanent and sets its combat strategy', async () => {
      const permanent = vi.spyOn(client.outpost, 'setPermanent').mockResolvedValue(ok() as never)
      const strategy = vi.spyOn(client.outpost, 'setCombatStrategy').mockResolvedValue(nok(OutpostError.NOT_OWNER) as never)
      const { wrapper } = createQueryWrapper()

      const makePermanent = renderHook(() => useSetOutpostPermanent('p1'), { wrapper })
      const setStrategy = renderHook(() => useSetOutpostCombatStrategy('p1'), { wrapper })
      await act(() => makePermanent.result.current.mutateAsync())
      await settle(() => setStrategy.result.current.mutateAsync(CombatStrategy.HOLD_THE_LINE))

      expect(permanent).toHaveBeenCalledWith('tok', { outpost_id: 'p1' })
      expect(strategy).toHaveBeenCalledWith('tok', { outpost_id: 'p1', combat_strategy: CombatStrategy.HOLD_THE_LINE })
      expect(radioError).toHaveBeenCalledWith('Vous n\'êtes pas propriétaire de cet avant-poste')
    })

    it('abandons an outpost: forgets it, announces the troops going home and calls back', async () => {
      vi.spyOn(client.outpost, 'abandon').mockResolvedValue(ok() as never)
      const onAbandoned = vi.fn()
      const { wrapper, queryClient } = createQueryWrapper()
      queryClient.setQueryData(outpostKeys.detail('p1'), { id: 'p1' })

      const { result } = renderHook(() => useAbandonOutpost('p1', onAbandoned), { wrapper })
      await act(() => result.current.mutateAsync())

      expect(queryClient.getQueryData(outpostKeys.detail('p1'))).toBeUndefined()
      expect(radioInfo).toHaveBeenCalledWith('Avant-poste abandonné : ses troupes rentrent à la ville la plus proche.')
      expect(onAbandoned).toHaveBeenCalled()
    })

    it('explains why an outpost cannot be abandoned', async () => {
      vi.spyOn(client.outpost, 'abandon').mockResolvedValue(nok(OutpostError.ABANDON_BLOCKED) as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useAbandonOutpost('p1'), { wrapper })
      await settle(() => result.current.mutateAsync())

      expect(radioInfo).not.toHaveBeenCalled()
      expect(radioError).toHaveBeenCalledWith('Impossible d\'abandonner : un combat, des troupes en route ou un aménagement en cours')
    })
  })
})
