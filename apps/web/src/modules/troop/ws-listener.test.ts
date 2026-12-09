import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import {
  AppEvent,
  TroopCode,
  type InterceptionUpdatedEventPayload,
  type TroopRecruitmentFinishedEventPayload,
} from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (payload: unknown) => void>(),
  invalidateQueries: vi.fn(),
  getQueryData: vi.fn(),
}))

vi.mock('#helpers/websocket', () => ({ wsClient: { on: (event: string, handler: (payload: unknown) => void) => mocks.handlers.set(event, handler) } }))
vi.mock('#helpers/query-client', () => ({ queryClient: { invalidateQueries: mocks.invalidateQueries, getQueryData: mocks.getQueryData } }))

import { INTERCEPTION_MISSED_RADIO, registerTroopWsListeners } from '#troop/ws-listener'
import { troopKeys } from '#troop/hooks'
import { postKeys } from '#movement/post/hooks'
import { resetRadio, useRadioMessages } from '#ui/radio/store'
import { reportKeys } from '#communication/report/hooks'
import { activityKeys } from '#location/activity-hooks'
import { mapKeys } from '#map/hooks'
import { wreckageKey } from '#map/wreckage'
import { playerKeys } from '#player/hooks'
import { cityKeys } from '#city/hooks'
import { outpostKeys } from '#outpost/hooks'
import { writeStoredLocation } from '#location/storage'
import { resetUnseen, useUnseenCount } from '#ui/shell/completion'

const radio = () => renderHook(() => useRadioMessages()).result.current
const emit = (event: AppEvent, payload: unknown = {}) => mocks.handlers.get(event)?.(payload)
const invalidated = () => mocks.invalidateQueries.mock.calls.map(([ { queryKey } ]) => queryKey)

const interception = (overrides: Partial<InterceptionUpdatedEventPayload> = {}): InterceptionUpdatedEventPayload => ({
  player_id: 'me',
  movement_id: null,
  post_id: 'post-1',
  event: 'missed',
  outcome: 'too_late',
  report_id: 'r1',
  ...overrides,
})

describe('movement control websocket listeners (slice 068)', () => {
  beforeAll(() => registerTroopWsListeners())

  afterEach(() => {
    resetRadio()
    mocks.invalidateQueries.mockReset()
    mocks.getQueryData.mockReset()
    resetUnseen()
    window.localStorage.clear()
  })

  it('reports a missed interception with « Lire »', () => {
    mocks.handlers.get(AppEvent.InterceptionUpdated)?.(interception())
    expect(radio()[0]).toMatchObject({
      channel: 'rapport',
      text: INTERCEPTION_MISSED_RADIO.too_late,
      action: 'Lire',
      link: { to: '/inbox/report', search: { detail: 'report:r1' } },
    })
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: postKeys.list })
  })

  it('stays silent while the interceptors wait', () => {
    mocks.handlers.get(AppEvent.InterceptionUpdated)?.(interception({ event: 'waiting', outcome: null, report_id: null }))
    expect(radio()).toHaveLength(0)
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: troopKeys.movements })
  })

  it('refreshes the movement, the slots and the posts on a halt, a redirection or a delay', () => {
    mocks.handlers.get(AppEvent.TroopMovementUpdated)?.({ player_id: 'me', movement_id: 'm1', event: 'halted' })
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: troopKeys.movement('m1') })
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: troopKeys.movementCapacity })
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: postKeys.list })
  })

  it('drops a withdrawn attack from « Entrants »', () => {
    mocks.handlers.get(AppEvent.MovementIncomingWithdrawn)?.({ player_id: 'me', movement_id: 'm2' })
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: troopKeys.incomingMovements })
  })

  it('refreshes the movements, the map knowledge and the wreckage when a movement arrives', () => {
    emit(AppEvent.TroopMovementFinished)

    expect(invalidated()).toEqual(expect.arrayContaining([
      troopKeys.movements,
      reportKeys.unreadCount,
      activityKeys.all,
      mapKeys.exploration,
      mapKeys.targets,
      mapKeys.markers,
      wreckageKey,
    ]))
  })

  it('refreshes the troops, the reports and the battle records after a battle', () => {
    emit(AppEvent.BattleFinished)

    expect(invalidated()).toEqual(expect.arrayContaining([ [ 'troops' ], [ 'reports' ], wreckageKey, playerKeys.profiles ]))
  })

  it('alerts on an incoming attack with a link to « Entrants » of the current location', () => {
    writeStoredLocation({ kind: 'outpost', id: 'o1' })

    emit(AppEvent.MovementIncoming, { movement_id: 'm9', arrive_at: Date.now() + 60_000 })

    expect(radio()[0]).toMatchObject({
      id: 'movement-incoming-m9',
      channel: 'alerte',
      text: expect.stringMatching(/^Attaque entrante ! Arrivée prévue /),
      link: { to: '/outpost/o1/world/movement', search: { tab: 'entrants', detail: 'incoming:m9' } },
    })
    expect(invalidated()).toEqual([ troopKeys.incomingMovements ])
  })

  it('alerts on an incoming attack without a link when no location is remembered', () => {
    emit(AppEvent.MovementIncoming, { movement_id: 'm9', arrive_at: Date.now() + 60_000 })

    expect(radio()[0].link).toBeUndefined()
  })

  it('refreshes the incoming attacks when a research finishes (Détection)', () => {
    emit(AppEvent.TechnologyResearchFinished)

    expect(invalidated()).toEqual([ troopKeys.incomingMovements ])
  })

  it('only refreshes on a progress event, even at the batch end (slice 078)', () => {
    mocks.getQueryData.mockReturnValue({ recruitment: { code: 'explorer', finish_at: Date.now() } })

    emit(AppEvent.TroopRecruitmentUpdated, { city_id: 'c1' })

    expect(radio()).toHaveLength(0)
    expect(renderHook(() => useUnseenCount('troops')).result.current).toBe(0)
    expect(invalidated()).toEqual([ troopKeys.cityList('c1'), cityKeys.detail('c1'), activityKeys.all ])
  })

  it('announces a finished batch once, with its count and city, and badges « Troupes » (slice 078)', () => {
    const finished: TroopRecruitmentFinishedEventPayload = {
      player_id: 'me',
      city_id: 'c1',
      city_name: 'Ville-Exemple',
      troop_code: TroopCode.EXPLORER,
      count: 40,
      started_at: 1000,
    }

    emit(AppEvent.TroopRecruitmentFinished, finished)

    expect(radio()).toHaveLength(1)
    expect(radio()[0]).toMatchObject({
      id: 'recruitment-finished-c1-1000',
      channel: 'chantier',
      text: 'Recrutement terminé : 40 explorateurs à Ville-Exemple',
      link: { to: '/city/c1/base/troop', search: { detail: 'troop:explorer' } },
    })
    expect(renderHook(() => useUnseenCount('troops')).result.current).toBe(1)
    expect(invalidated()).toEqual([ troopKeys.cityList('c1'), activityKeys.all ])

    // A retried job may send it twice: the message is replaced in place.
    emit(AppEvent.TroopRecruitmentFinished, finished)
    expect(radio()).toHaveLength(1)
  })

  it('reports a dropped recruitment with a link to the troops of the city', () => {
    emit(AppEvent.TroopQueueItemDropped, { city_id: 'c1', troop_code: 'explorer', error_code: 'unknown:code' })

    expect(radio()[0]).toMatchObject({
      persistent: true,
      text: expect.stringMatching(/^Recrutement retiré de la file : /),
      link: { to: '/city/c1/base/troop' },
    })
    expect(invalidated()).toEqual([ troopKeys.cityList('c1'), activityKeys.all ])
  })

  it('refreshes the outposts and the map when an outpost is created or deleted', () => {
    emit(AppEvent.OutpostCreated)
    emit(AppEvent.OutpostDeleted, { outpost_id: 'o2' })

    expect(invalidated()).toEqual([
      outpostKeys.all,
      mapKeys.exploration,
      mapKeys.markers,
      outpostKeys.all,
      outpostKeys.detail('o2'),
      mapKeys.markers,
    ])
  })
})
