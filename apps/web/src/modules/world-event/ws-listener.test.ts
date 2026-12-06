import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { AppEvent, type WorldEventCoverageEventPayload } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({ handlers: new Map<string, (payload: unknown) => void>() }))

vi.mock('#helpers/websocket', () => ({ wsClient: { on: (event: string, handler: (payload: unknown) => void) => mocks.handlers.set(event, handler) } }))

import { queryClient } from '#helpers/query-client'
import { registerWorldEventWsListeners, resetTierToasts } from '#world-event/ws-listener'
import { worldEventKeys } from '#world-event/hooks'
import { expeditionKeys } from '#expedition/hooks'
import { reportKeys } from '#communication/report/hooks'
import { troopKeys } from '#troop/hooks'
import { cityKeys } from '#city/hooks'
import { outpostKeys } from '#outpost/hooks'
import { resetRadio, useRadioMessages } from '#ui/radio/store'

const radio = () => renderHook(() => useRadioMessages()).result.current
const emit = (event: AppEvent, payload: unknown) => mocks.handlers.get(event)?.(payload)
const eventsPage = { to: '/events' }

const coverage = (overrides: Partial<WorldEventCoverageEventPayload> = {}): WorldEventCoverageEventPayload => ({
  world_event_id: 'we-1',
  code: 'radioactive_storm',
  change: 'reached',
  location: { kind: 'city', id: 'c1', name: 'Aube' },
  coordinates: { x: 12, y: 40 },
  ...overrides,
})

describe('world event websocket listeners (slice 053)', () => {
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  const invalidated = () => invalidate.mock.calls.map(([ filters ]) => filters?.queryKey)

  beforeAll(() => registerWorldEventWsListeners())

  afterEach(() => {
    resetRadio()
    resetTierToasts()
    invalidate.mockClear()
  })

  it('announces a new event on « MONDE » and refreshes the badges, the sites and the Journal', () => {
    emit(AppEvent.WorldEventUpdated, { world_event_id: 'we-1', kind: 'opportunity', code: 'merchant_caravan', status: 'announced' })

    expect(radio()[0]).toMatchObject({ channel: 'monde', text: 'Nouvel événement : Caravane marchande', link: eventsPage })
    expect(invalidated()).toEqual(expect.arrayContaining([
      worldEventKeys.all,
      [ 'world', 'sites' ],
      [ 'world', 'wreckage' ],
      reportKeys.unreadCount,
      expeditionKeys.journal,
    ]))
  })

  it('stays silent when an event finishes', () => {
    emit(AppEvent.WorldEventUpdated, { world_event_id: 'we-1', kind: 'opportunity', code: 'merchant_caravan', status: 'finished' })

    expect(radio()).toHaveLength(0)
    expect(invalidated()).toContainEqual(worldEventKeys.all)
  })

  it('alerts on a horde wave and refreshes the incoming attacks and the horde detail', () => {
    emit(AppEvent.WorldEventHordeWave, { world_event_id: 'we-2', wave: 3, wave_count: 6, arrive_from: 0, arrive_to: 0 })

    expect(radio()[0]).toMatchObject({ channel: 'alerte', text: 'Nuit des cendres : vague 3/6 en approche', link: eventsPage })
    expect(invalidated()).toEqual(expect.arrayContaining([ troopKeys.incomingMovements, worldEventKeys.horde('we-2') ]))
  })

  it('refreshes the city a storm reaches and says so on the radio', () => {
    emit(AppEvent.WorldEventCoverage, coverage())

    expect(radio()[0]).toMatchObject({ channel: 'monde', text: 'La tempête radioactive atteint Aube (12, 40) : production −30 %.', link: eventsPage })
    expect(invalidated()).toEqual([ cityKeys.detail('c1') ])
  })

  it('refreshes the outpost and the incoming attacks when the mist leaves it', () => {
    emit(AppEvent.WorldEventCoverage, coverage({ code: 'mist', change: 'left', location: { kind: 'outpost', id: 'o1', name: null } }))

    expect(radio()[0]).toMatchObject({ text: 'La brume se lève sur Avant-poste (12, 40).' })
    expect(invalidated()).toEqual([ outpostKeys.detail('o1'), troopKeys.incomingMovements ])
  })

  it('has no radio line for the coverage of another kind of event', () => {
    emit(AppEvent.WorldEventCoverage, coverage({ code: 'ash_night' }))

    expect(radio()).toHaveLength(0)
  })

  it('announces each horde tier once', () => {
    emit(AppEvent.WorldEventScoreUpdated, { world_event_id: 'we-3', destroyed_ratio: 0.4, tier: 1 })
    emit(AppEvent.WorldEventScoreUpdated, { world_event_id: 'we-3', destroyed_ratio: 0.45, tier: 1 })

    expect(radio()).toHaveLength(1)
    expect(radio()[0]).toMatchObject({ id: 'horde-tier-we-3-1', channel: 'monde', link: eventsPage })
    expect(invalidated()).toEqual(expect.arrayContaining([ worldEventKeys.list, worldEventKeys.horde('we-3') ]))
  })
})
