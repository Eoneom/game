import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { AppEvent, TechnologyCode } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({ handlers: new Map<string, (payload: unknown) => void>() }))

vi.mock('#helpers/websocket', () => ({ wsClient: { on: (event: string, handler: (payload: unknown) => void) => mocks.handlers.set(event, handler) } }))

import { queryClient } from '#helpers/query-client'
import { registerTechnologyWsListeners } from '#technology/ws-listener'
import { technologyKeys } from '#technology/hooks'
import { activityKeys } from '#location/activity-hooks'
import { resetRadio, useRadioMessages } from '#ui/radio/store'
import { resetUnseen, useUnseenCount } from '#ui/shell/completion'

const radio = () => renderHook(() => useRadioMessages()).result.current
const emit = (event: AppEvent, payload: unknown = {}) => mocks.handlers.get(event)?.(payload)

describe('technology websocket listeners', () => {
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  const invalidated = () => invalidate.mock.calls.map(([ filters ]) => filters?.queryKey)

  beforeAll(() => registerTechnologyWsListeners())

  afterEach(() => {
    resetRadio()
    resetUnseen()
    queryClient.clear()
    invalidate.mockClear()
  })

  it('names the finished research from any cached activity and links its city', () => {
    queryClient.setQueryData(activityKeys.outpost('o1'), { research: null })
    queryClient.setQueryData(activityKeys.city('c1'), { research: { code: TechnologyCode.ARCHITECTURE, level: 1, city_id: 'c1' } })

    emit(AppEvent.TechnologyResearchFinished)

    expect(radio()[0]).toMatchObject({
      channel: 'chantier',
      text: 'Recherche terminée : Architecture niveau 2.',
      link: { to: '/city/c1/base/technology', search: { detail: 'technology:architecture' } },
    })
    expect(renderHook(() => useUnseenCount('technologies')).result.current).toBe(1)
    expect(invalidated()).toEqual(expect.arrayContaining([ technologyKeys.all, [ 'building' ], [ 'troop' ], activityKeys.all ]))
  })

  it('says « Recherche terminée. » without a cached activity', () => {
    emit(AppEvent.TechnologyResearchFinished)

    expect(radio()[0]).toMatchObject({ text: 'Recherche terminée.', link: undefined })
  })

  it('reports a dropped research with the generic reason for an unknown code', () => {
    emit(AppEvent.TechnologyQueueItemDropped, { city_id: 'c1', technology_code: TechnologyCode.ARCHITECTURE, error_code: 'unknown:code' })

    expect(radio()[0]).toMatchObject({
      persistent: true,
      text: expect.stringMatching(/^Recherche retirée de la file : .+/),
      link: { to: '/city/c1/base/technology' },
    })
    expect(invalidated()).toEqual([ technologyKeys.all, activityKeys.all ])
  })
})
