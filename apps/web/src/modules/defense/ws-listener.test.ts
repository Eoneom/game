import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { AppEvent, DefenseCode, DefenseError } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({ handlers: new Map<string, (payload: unknown) => void>() }))

vi.mock('#helpers/websocket', () => ({ wsClient: { on: (event: string, handler: (payload: unknown) => void) => mocks.handlers.set(event, handler) } }))

import { queryClient } from '#helpers/query-client'
import { registerDefenseWsListeners } from '#defense/ws-listener'
import { defenseKeys } from '#defense/hooks'
import { cityKeys } from '#city/hooks'
import { activityKeys } from '#location/activity-hooks'
import { resetRadio, useRadioMessages } from '#ui/radio/store'
import { resetUnseen, useUnseenCount } from '#ui/shell/completion'

const radio = () => renderHook(() => useRadioMessages()).result.current
const emit = (event: AppEvent, payload: unknown = {}) => mocks.handlers.get(event)?.(payload)

describe('defense websocket listeners', () => {
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  const invalidated = () => invalidate.mock.calls.map(([ filters ]) => filters?.queryKey)

  beforeAll(() => registerDefenseWsListeners())

  afterEach(() => {
    resetRadio()
    resetUnseen()
    queryClient.clear()
    invalidate.mockClear()
  })

  it('announces a fortification batch that ends now and badges « Défense »', () => {
    queryClient.setQueryData(activityKeys.city('c1'), { fortification: { code: DefenseCode.TURRET, finish_at: Date.now() + 1000 } })

    emit(AppEvent.DefenseBuildUpdated, { city_id: 'c1' })

    expect(radio()[0]).toMatchObject({ channel: 'chantier', text: 'Fortification terminée : Tourelle.', link: { to: '/city/c1/base/defense' } })
    expect(renderHook(() => useUnseenCount('defense')).result.current).toBe(1)
    expect(invalidated()).toEqual([ defenseKeys.list('c1'), cityKeys.detail('c1'), activityKeys.all ])
  })

  it('stays silent while the batch still has units to build', () => {
    queryClient.setQueryData(activityKeys.city('c1'), { fortification: { code: DefenseCode.TURRET, finish_at: Date.now() + 600_000 } })

    emit(AppEvent.DefenseBuildUpdated, { city_id: 'c1' })

    expect(radio()).toHaveLength(0)
    expect(invalidated()).toContainEqual(defenseKeys.list('c1'))
  })

  it('reports a dropped fortification with its reason', () => {
    emit(AppEvent.DefenseQueueItemDropped, { city_id: 'c1', defense_code: DefenseCode.RAMPART, error_code: DefenseError.CAPACITY_EXCEEDED })

    expect(radio()[0]).toMatchObject({
      persistent: true,
      text: 'Fortification retirée de la file : Capacité de défense de l\'enceinte dépassée',
      link: { to: '/city/c1/base/defense' },
    })
    expect(invalidated()).toEqual([ defenseKeys.list('c1'), activityKeys.all ])
  })

  it('refreshes the capacity after a building level and every defense after a battle', () => {
    emit(AppEvent.BuildingUpgradeFinished, { city_id: 'c3' })
    emit(AppEvent.BattleFinished)

    expect(invalidated()).toEqual([ defenseKeys.list('c3'), defenseKeys.all ])
  })
})
