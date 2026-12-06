import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { AppEvent, ExchangeResource } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({ handlers: new Map<string, (payload: unknown) => void>(), on: vi.fn() }))

vi.mock('#helpers/websocket', () => ({
  wsClient: {
    on: (event: string, handler: (payload: unknown) => void) => {
      mocks.on(event)
      mocks.handlers.set(event, handler)
    },
  },
}))

import { queryClient } from '#helpers/query-client'
import { registerExchangeWsListeners } from '#exchange/ws-listener'
import { exchangeKeys } from '#exchange/hooks'
import { reportKeys } from '#communication/report/hooks'
import { activityKeys } from '#location/activity-hooks'
import { resetRadio, useRadioMessages } from '#ui/radio/store'

const radio = () => renderHook(() => useRadioMessages()).result.current
const emit = (event: AppEvent, payload: unknown = {}) => mocks.handlers.get(event)?.(payload)

describe('exchange websocket listeners (slice 035)', () => {
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  const invalidated = () => invalidate.mock.calls.map(([ filters ]) => filters?.queryKey)

  beforeAll(() => {
    registerExchangeWsListeners()
    registerExchangeWsListeners()
  })

  afterEach(() => {
    resetRadio()
    invalidate.mockClear()
  })

  it('registers its handlers once', () => {
    expect(mocks.on).toHaveBeenCalledTimes(2)
  })

  it('refreshes the book, the trades and the quick trade summary of the resource', () => {
    emit(AppEvent.ExchangeBookUpdated, { resource: 'plastic' })

    expect(invalidated()).toEqual([ exchangeKeys.book(ExchangeResource.PLASTIC), exchangeKeys.trades(ExchangeResource.PLASTIC), exchangeKeys.summary ])
    expect(radio()).toHaveLength(0)
  })

  it.each([
    [ 1, /^Bourse : 1 lot échangé à 12 eau/ ],
    [ 3, /^Bourse : 3 lots échangés à 12 eau/ ],
  ])('announces %i filled lot(s) with the price and refreshes the convoys', (lots, text) => {
    emit(AppEvent.ExchangeFilled, { lots, price: 12 })

    expect(radio()[0]).toMatchObject({ channel: 'info', text: expect.stringMatching(text), link: { to: '/exchange' } })
    expect(invalidated()).toEqual(expect.arrayContaining([ exchangeKeys.mine, reportKeys.unreadCount, activityKeys.all, [ 'movements' ] ]))
  })
})
