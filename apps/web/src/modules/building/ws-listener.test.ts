import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { AppEvent, BuildingCode, BuildingError } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({ handlers: new Map<string, (payload: unknown) => void>() }))

vi.mock('#helpers/websocket', () => ({ wsClient: { on: (event: string, handler: (payload: unknown) => void) => mocks.handlers.set(event, handler) } }))

import { queryClient } from '#helpers/query-client'
import { registerBuildingWsListeners } from '#building/ws-listener'
import { buildingKeys } from '#building/hooks'
import { cityKeys } from '#city/hooks'
import { defenseKeys } from '#defense/hooks'
import { troopKeys } from '#troop/hooks'
import { activityKeys } from '#location/activity-hooks'
import { resetRadio, useRadioMessages } from '#ui/radio/store'
import { resetUnseen, useUnseenCount } from '#ui/shell/completion'

const radio = () => renderHook(() => useRadioMessages()).result.current
const emit = (event: AppEvent, payload: unknown) => mocks.handlers.get(event)?.(payload)

describe('building websocket listeners', () => {
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  const invalidated = () => invalidate.mock.calls.map(([ filters ]) => filters?.queryKey)

  beforeAll(() => registerBuildingWsListeners())

  afterEach(() => {
    resetRadio()
    resetUnseen()
    queryClient.clear()
    invalidate.mockClear()
  })

  it('announces the finished building read from the cached activity, badges the dock and refreshes the city', () => {
    queryClient.setQueryData(activityKeys.city('c1'), { building: { code: BuildingCode.MUSHROOM_FARM, level: 3 } })

    emit(AppEvent.BuildingUpgradeFinished, { city_id: 'c1' })

    expect(radio()[0]).toMatchObject({
      channel: 'chantier',
      text: 'Construction terminée : Ferme à champignons niveau 4.',
      link: { to: '/city/c1/base/building' },
    })
    expect(renderHook(() => useUnseenCount('buildings')).result.current).toBe(1)
    expect(invalidated()).toEqual(expect.arrayContaining([
      buildingKeys.list('c1'),
      cityKeys.detail('c1'),
      defenseKeys.list('c1'),
      troopKeys.cityList('c1'),
      activityKeys.all,
    ]))
  })

  it('says « Construction terminée. » when the activity is not cached', () => {
    emit(AppEvent.BuildingUpgradeFinished, { city_id: 'c2' })

    expect(radio()[0]).toMatchObject({ text: 'Construction terminée.', link: { to: '/city/c2/base/building' } })
  })

  it('keeps a dropped queue item on the radio as an error with its reason', () => {
    emit(AppEvent.BuildingQueueItemDropped, { city_id: 'c1', building_code: BuildingCode.MUSHROOM_FARM, error_code: BuildingError.MAX_LEVEL_REACHED })

    expect(radio()[0]).toMatchObject({
      channel: 'chantier',
      persistent: true,
      text: 'Construction retirée de la file : Ce bâtiment a atteint son niveau maximum',
      link: { to: '/city/c1/base/building' },
    })
    expect(invalidated()).toEqual([ buildingKeys.list('c1'), activityKeys.all ])
  })
})
