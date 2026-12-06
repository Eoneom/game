import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { AppEvent, type OccupationEventSummary } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (payload: unknown) => void>(),
  on: vi.fn(),
  get: vi.fn(),
}))

vi.mock('#helpers/websocket', () => ({
  wsClient: {
    on: (event: string, handler: (payload: unknown) => void) => {
      mocks.on(event)
      mocks.handlers.set(event, handler)
    },
  },
}))
vi.mock('#helpers/api', () => ({ client: { occupation: { get: mocks.get } } }))

import { queryClient } from '#helpers/query-client'
import { registerOccupationWsListeners } from '#occupation/ws-listener'
import { resetRadio, useRadioMessages } from '#ui/radio/store'
import { ok, nok } from '../../test-utils/query'

const radio = () => renderHook(() => useRadioMessages()).result.current
const emit = (event: AppEvent, payload: unknown) => mocks.handlers.get(event)?.(payload)

const summary: OccupationEventSummary = {
  id: 'occ-1',
  location: { kind: 'city', id: 'c1', name: 'Bourg-Sud' },
  coordinates: { x: 12, y: 4 },
  owner_player_id: 'owner',
  occupier_player_id: 'occupier',
}

describe('occupation websocket listeners (slice 070 §9)', () => {
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  const invalidated = () => invalidate.mock.calls.map(([ filters ]) => filters?.queryKey)

  beforeAll(() => {
    registerOccupationWsListeners()
    registerOccupationWsListeners()
  })

  afterEach(() => {
    resetRadio()
    invalidate.mockClear()
    mocks.get.mockReset()
    window.localStorage.clear()
  })

  it('registers its handlers once', () => {
    expect(mocks.on).toHaveBeenCalledTimes(3)
  })

  it('alerts the owner with the occupier\'s name and a link to the report', async () => {
    window.localStorage.setItem('token', 't')
    mocks.get.mockResolvedValue(ok({ occupation: { role: 'owner', occupier: { name: 'Occupant' } } }))

    emit(AppEvent.OccupationStarted, { occupation: summary, report_id: 'r1' })

    await waitFor(() => expect(radio()).toHaveLength(1))
    expect(mocks.get).toHaveBeenCalledWith('t', { occupation_id: 'occ-1' })
    expect(radio()[0]).toMatchObject({
      channel: 'alerte',
      text: 'Bourg-Sud est occupée par Occupant',
      action: 'Lire',
      link: { to: '/inbox/report', search: { detail: 'report:r1' } },
    })
    expect(invalidated()).toEqual(expect.arrayContaining([ [ 'occupation' ], [ 'reports' ], [ 'movements' ] ]))
  })

  it('tells the occupier its garrison is in place, on « RAPPORT »', async () => {
    window.localStorage.setItem('token', 't')
    mocks.get.mockResolvedValue(ok({ occupation: { role: 'occupier', occupier: { name: 'Occupant' } } }))

    emit(AppEvent.OccupationStarted, { occupation: summary, report_id: 'r1' })

    await waitFor(() => expect(radio()).toHaveLength(1))
    expect(radio()[0]).toMatchObject({
      channel: 'rapport',
      text: 'Occupation de Bourg-Sud : la garnison est en place',
      action: 'Lire',
    })
  })

  it('reports the start to the others on « RAPPORT »', async () => {
    window.localStorage.setItem('token', 't')
    mocks.get.mockResolvedValue(ok({ occupation: { role: 'ally', occupier: { name: 'Occupant' } } }))

    emit(AppEvent.OccupationStarted, { occupation: summary, report_id: null })

    await waitFor(() => expect(radio()).toHaveLength(1))
    expect(radio()[0]).toMatchObject({ channel: 'rapport', text: 'Bourg-Sud est occupée par Occupant', link: undefined })
  })

  it.each([
    [ 'without a session', null ],
    [ 'when the read fails', () => mocks.get.mockResolvedValue(nok('occupation:not-found')) ],
    [ 'when the read throws', () => mocks.get.mockRejectedValue(new Error('offline')) ],
  ])('still reports the start, without a name, %s', async (_, arrange) => {
    if (arrange) {
      window.localStorage.setItem('token', 't')
      arrange()
    }

    emit(AppEvent.OccupationStarted, { occupation: { ...summary, location: { kind: 'outpost', id: 'o1', name: null } }, report_id: null })

    await waitFor(() => expect(radio()).toHaveLength(1))
    expect(radio()[0]).toMatchObject({ channel: 'rapport', text: 'Avant-poste (12, 4) est occupée' })
  })

  it.each([
    [ 'resistance_high', 'alerte', 'Bourg-Sud : la résistance atteint 75' ],
    [ 'tribute_full', 'info', 'Bourg-Sud : le tribut est plein, rapatriez-le' ],
  ])('puts the %s alert on the radio', (alert, channel, text) => {
    emit(AppEvent.OccupationUpdated, { occupation: summary, resistance: 75, coverage: 1, tribute: {}, alert })

    expect(radio()[0]).toMatchObject({ id: `occupation-occ-1-${alert}`, channel, text })
  })

  it('only refreshes on an update without alert', () => {
    emit(AppEvent.OccupationUpdated, { occupation: summary, resistance: 10, coverage: 1, tribute: {}, alert: null })

    expect(radio()).toHaveLength(0)
    expect(invalidated()).toContainEqual([ 'occupation' ])
  })

  it('reports the end with its reason', () => {
    emit(AppEvent.OccupationEnded, { occupation: summary, reason: 'revolt', report_id: 'r2' })

    expect(radio()[0]).toMatchObject({
      channel: 'rapport',
      text: 'Fin de l\'occupation de Bourg-Sud : révolte victorieuse',
      action: 'Lire',
    })
    expect(invalidated()).toContainEqual([ 'reports' ])
  })
})
