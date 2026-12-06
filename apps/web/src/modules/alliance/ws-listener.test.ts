import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { AppEvent } from '@eoneom/api-client'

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
import { registerAllianceWsListeners } from '#alliance/ws-listener'
import { allianceKeys } from '#alliance/hooks'
import { reportKeys } from '#communication/report/hooks'
import { resetRadio, useRadioMessages } from '#ui/radio/store'

const radio = () => renderHook(() => useRadioMessages()).result.current
const emit = (event: AppEvent, payload: unknown = {}) => mocks.handlers.get(event)?.(payload)

describe('alliance websocket listeners', () => {
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  const remove = vi.spyOn(queryClient, 'removeQueries')
  const invalidated = () => invalidate.mock.calls.map(([ filters ]) => filters?.queryKey)

  beforeAll(() => {
    registerAllianceWsListeners()
    registerAllianceWsListeners()
  })

  afterEach(() => {
    resetRadio()
    invalidate.mockClear()
    remove.mockClear()
  })

  it('registers its handlers once', () => {
    expect(mocks.on).toHaveBeenCalledTimes(new Set(mocks.on.mock.calls.map(([ event ]) => event)).size)
  })

  it('refreshes the alliance and the reinforcements when the alliance changes', () => {
    emit(AppEvent.AllianceUpdated)

    expect(invalidated()).toEqual([ allianceKeys.all, [ 'reinforcements' ] ])
  })

  it.each([ AppEvent.TroopMovementFinished, AppEvent.BattleFinished ])('refreshes the stationed troops on %s', event => {
    emit(event)

    expect(invalidated()).toEqual([ [ 'reinforcements' ] ])
  })

  it('announces an invitation and an application with a link to the alliance page', () => {
    emit(AppEvent.AllianceInvitationReceived)
    emit(AppEvent.AllianceApplicationReceived)

    expect(radio().map(message => [ message.text, message.link?.to ])).toEqual([
      [ 'Nouvelle invitation d\'alliance', '/alliance' ],
      [ 'Nouvelle candidature à votre alliance', '/alliance' ],
    ])
    expect(invalidated()).toEqual([ allianceKeys.invitations, allianceKeys.applications ])
  })

  it('confirms joining an alliance', () => {
    emit(AppEvent.AllianceJoined)

    expect(radio()[0]).toMatchObject({ channel: 'info', text: 'Vous avez rejoint une alliance' })
    expect(invalidated()).toContainEqual(allianceKeys.all)
  })

  it.each([
    [ 'leave', 'Vous avez quitté votre alliance' ],
    [ 'kick', 'Vous avez été exclu de votre alliance' ],
    [ 'dissolve', 'Votre alliance a été dissoute' ],
  ])('explains a %s and forgets the alliance chat', (reason, text) => {
    emit(AppEvent.AllianceLeft, { reason })

    expect(radio()[0]).toMatchObject({ text })
    expect(remove).toHaveBeenCalledWith({ queryKey: [ 'chat', 'alliance' ] })
    expect(invalidated()).toEqual(expect.arrayContaining([ allianceKeys.all, [ 'movements' ] ]))
  })

  it('announces allied reinforcements arriving and leaving the city', () => {
    emit(AppEvent.ReinforcementArrived, { city_id: 'c1' })
    emit(AppEvent.ReinforcementRecalled, { city_id: 'c1' })

    expect(radio().map(message => message.text)).toEqual([
      'Des renforts alliés sont arrivés dans votre ville',
      'Des renforts alliés ont quitté votre ville',
    ])
    expect(invalidated()).toEqual([
      allianceKeys.reinforcements('c1'),
      reportKeys.unreadCount,
      [ 'reports' ],
      allianceKeys.reinforcements('c1'),
    ])
  })
})
