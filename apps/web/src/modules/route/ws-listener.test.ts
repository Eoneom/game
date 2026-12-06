import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { AppEvent, type RouteUpdatedEventPayload } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({ handlers: new Map<string, (payload: unknown) => void>() }))

vi.mock('#helpers/websocket', () => ({ wsClient: { on: (event: string, handler: (payload: unknown) => void) => mocks.handlers.set(event, handler) } }))

import { queryClient } from '#helpers/query-client'
import { registerRouteWsListeners } from '#route/ws-listener'
import { routeKeys } from '#route/hooks'
import { reportKeys } from '#communication/report/hooks'
import { writeStoredLocation } from '#location/storage'
import { resetRadio, useRadioMessages } from '#ui/radio/store'

const radio = () => renderHook(() => useRadioMessages()).result.current
const emit = (event: AppEvent, payload: unknown) => mocks.handlers.get(event)?.(payload)

const updated = (overrides: Partial<RouteUpdatedEventPayload> = {}): RouteUpdatedEventPayload => ({
  route_id: 'route-1',
  event: 'paused',
  pause_reason: 'no_carriers',
  skip_reason: null,
  report_id: null,
  ...overrides,
})

describe('route websocket listeners (slice 061)', () => {
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  const invalidated = () => invalidate.mock.calls.map(([ filters ]) => filters?.queryKey)

  beforeAll(() => registerRouteWsListeners())

  afterEach(() => {
    resetRadio()
    queryClient.clear()
    invalidate.mockClear()
    window.localStorage.clear()
  })

  it('names a route the game paused, read from the cached list before the refetch, with a link to its detail', () => {
    queryClient.setQueryData(routeKeys.list, [ { id: 'route-1', name: 'Eau vers le nord' } ])
    writeStoredLocation({ kind: 'city', id: 'c1' })

    emit(AppEvent.RouteUpdated, updated())

    expect(radio()[0]).toMatchObject({
      channel: 'info',
      text: 'Route « Eau vers le nord » en pause : Plus de transporteurs',
      link: { to: '/city/c1/world/movement', search: { tab: 'routes', detail: 'route:route-1' } },
    })
    expect(invalidated()).toEqual(expect.arrayContaining([ routeKeys.all, [ 'movements' ], [ 'troops' ] ]))
  })

  it('falls back to « une route » for an unknown route and stays silent on other route events', () => {
    emit(AppEvent.RouteUpdated, updated())
    emit(AppEvent.RouteUpdated, updated({ route_id: 'route-2', event: 'departed', pause_reason: null }))

    expect(radio().map(message => message.text)).toEqual([ 'Route « une route » en pause : Plus de transporteurs' ])
    expect(radio()[0].link).toBeUndefined()
    expect(invalidated().filter(key => key === routeKeys.all)).toHaveLength(2)
  })

  it.each([
    [ 'TAG', '[TAG] Allié' ],
    [ null, 'Allié' ],
  ])('announces a delivery from an ally (tag %s) with a link to its report', (sender_tag, sender) => {
    emit(AppEvent.RouteDelivered, {
      report_id: 'r1',
      sender_player_id: 'p2',
      sender_name: 'Allié',
      sender_tag,
      resources: { plastic: 100, mushroom: 0, plasma: 0, water: 0 },
    })

    expect(radio()[0]).toMatchObject({
      channel: 'info',
      text: expect.stringMatching(new RegExp(`^Livraison de ${sender.replace(/[[\]]/g, '\\$&')} : 100`)),
      link: { to: '/inbox/report', search: { detail: 'report:r1' } },
    })
    expect(invalidated()).toEqual([ reportKeys.unreadCount, [ 'reports' ], [ 'city' ] ])
  })
})
