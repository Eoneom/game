import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { AppEvent, DefenseCode, DefenseError, type DefenseBuildFinishedEventPayload } from '@eoneom/api-client'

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

  it('only refreshes on a progress event, even at the batch end (slice 078)', () => {
    queryClient.setQueryData(activityKeys.city('c1'), { fortification: { code: DefenseCode.TURRET, finish_at: Date.now() + 1000 } })

    emit(AppEvent.DefenseBuildUpdated, { city_id: 'c1' })

    expect(radio()).toHaveLength(0)
    expect(renderHook(() => useUnseenCount('defense')).result.current).toBe(0)
    expect(invalidated()).toEqual([ defenseKeys.list('c1'), cityKeys.detail('c1'), activityKeys.all ])
  })

  it('announces a finished batch once, with its count and city, and badges « Défense » (slice 078)', () => {
    const finished: DefenseBuildFinishedEventPayload = {
      player_id: 'me',
      city_id: 'c1',
      city_name: 'Ville-Exemple',
      defense_code: DefenseCode.TURRET,
      count: 12,
      started_at: 2000,
    }

    emit(AppEvent.DefenseBuildFinished, finished)

    expect(radio()).toHaveLength(1)
    expect(radio()[0]).toMatchObject({
      id: 'fortification-finished-c1-2000',
      channel: 'chantier',
      text: 'Fortification terminée : 12 tourelles à Ville-Exemple',
      link: { to: '/city/c1/base/defense', search: { detail: 'defense:turret' } },
    })
    expect(renderHook(() => useUnseenCount('defense')).result.current).toBe(1)
    expect(invalidated()).toEqual([ defenseKeys.list('c1'), activityKeys.all ])

    // A retried job may send it twice: the message is replaced in place.
    emit(AppEvent.DefenseBuildFinished, finished)
    expect(radio()).toHaveLength(1)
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
