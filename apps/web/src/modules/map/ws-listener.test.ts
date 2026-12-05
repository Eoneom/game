import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { AppEvent } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (payload: unknown) => void>(),
  invalidateQueries: vi.fn(),
  setQueryData: vi.fn(),
}))

vi.mock('#helpers/websocket', () => ({ wsClient: { on: (event: string, handler: (payload: unknown) => void) => mocks.handlers.set(event, handler) } }))
vi.mock('#helpers/query-client', () => ({ queryClient: { invalidateQueries: mocks.invalidateQueries, setQueryData: mocks.setQueryData } }))

import { registerMapWsListeners } from '#map/ws-listener'
import { mapKeys } from '#map/hooks'
import { wreckageKey } from '#map/wreckage'
import { expeditionKeys } from '#expedition/hooks'
import { reportKeys } from '#communication/report/hooks'
import { postKeys } from '#movement/post/hooks'
import { troopKeys } from '#troop/hooks'
import type { WorldTerrainGrid } from '#map/relief'
import { resetRadio, useRadioMessages } from '#ui/radio/store'

const radio = () => renderHook(() => useRadioMessages()).result.current
const emit = (event: AppEvent, payload: unknown = {}) => mocks.handlers.get(event)?.(payload)
const invalidated = () => mocks.invalidateQueries.mock.calls.map(([ { queryKey } ]) => queryKey)

describe('map websocket listeners (slice 064)', () => {
  beforeAll(() => registerMapWsListeners())

  afterEach(() => {
    resetRadio()
    mocks.invalidateQueries.mockReset()
    mocks.setQueryData.mockReset()
  })

  it('patches the revealed cells into the cached terrain, refetches the knowledge and announces the sites found', () => {
    emit(AppEvent.WorldMapRevealed, {
      revealer_id: 'me',
      revision: 2,
      cells: [ [ 1, 1, 4, 120, 0, 0, 0, 0, 0 ] ],
      sites_found: [ { name: 'Le silo effondré', x: 12, y: 34 } ],
    })

    expect(mocks.setQueryData).toHaveBeenCalledWith(mapKeys.terrain, expect.any(Function))
    const patch = mocks.setQueryData.mock.calls[0][1] as (grid: WorldTerrainGrid | undefined) => WorldTerrainGrid | undefined
    expect(patch(undefined)).toBeUndefined()
    const grid: WorldTerrainGrid = {
      size: 2,
      seed: 1,
      generator_version: 1,
      terrain: new Uint8Array([ 9, 9, 9, 9 ]),
      ids: [],
      altitude: new Uint8Array(4),
      features: new Uint8Array(4),
      unknown_index: 9,
    }
    expect(patch(grid)?.terrain[0]).toBe(4)
    expect(invalidated()).toEqual(expect.arrayContaining([
      mapKeys.exploration,
      mapKeys.markers,
      mapKeys.targets,
      expeditionKeys.sites,
      wreckageKey,
    ]))
    expect(radio()[0]).toMatchObject({ channel: 'monde', text: expect.stringMatching(/^Site repéré : Le silo effondré .*12.*34/) })
  })

  it('refetches the whole map when the shared knowledge changes', () => {
    emit(AppEvent.WorldKnowledgeChanged)

    expect(invalidated()).toEqual(expect.arrayContaining([ mapKeys.terrain, mapKeys.exploration, mapKeys.sightings, wreckageKey ]))
    expect(radio()).toHaveLength(0)
  })

  it('refetches what is in view when a vision source changes', () => {
    emit(AppEvent.WorldVisionChanged)

    expect(invalidated()).toEqual([ mapKeys.exploration, mapKeys.markers, mapKeys.sightings ])
  })

  it('announces a first contact with a link to its report', () => {
    emit(AppEvent.WorldFirstContact, { report_id: 'r7', other: { player_id: 'p2', name: 'Voisine', faction_code: 'x' }, coordinates: { x: 5, y: 6 } })

    expect(radio()[0]).toMatchObject({
      channel: 'rapport',
      text: expect.stringMatching(/^Premier contact : Voisine /),
      action: 'Lire',
      link: { to: '/inbox/report', search: { detail: 'report:r7' } },
    })
    expect(invalidated()).toEqual([ reportKeys.unreadCount ])
  })

  it.each([
    [ 'expired', 'Fin du stationnement : vos troupes rentrent' ],
    [ 'lost', 'Poste perdu' ],
    [ 'halted', 'Vos troupes font halte' ],
    [ 'intercept_waiting', 'Interception en place : vos troupes attendent leur cible' ],
  ])('announces a %s field post on the radio', (event, text) => {
    emit(AppEvent.FieldPostUpdated, { post_id: 'p1', event, coordinates: { x: 3, y: 4 }, report_id: 'r1' })

    expect(radio()[0]).toMatchObject({
      channel: 'rapport',
      text: expect.stringContaining(text),
      link: { to: '/inbox/report', search: { detail: 'report:r1' } },
    })
    expect(invalidated()).toEqual(expect.arrayContaining([ postKeys.list, troopKeys.movements, troopKeys.movementCapacity ]))
  })

  it('refreshes the posts silently on other post events, and links no report when there is none', () => {
    emit(AppEvent.FieldPostUpdated, { post_id: 'p1', event: 'created', coordinates: { x: 3, y: 4 }, report_id: null })
    expect(radio()).toHaveLength(0)
    expect(invalidated()).toContainEqual(postKeys.list)

    emit(AppEvent.FieldPostUpdated, { post_id: 'p2', event: 'lost', coordinates: { x: 3, y: 4 }, report_id: null })
    expect(radio()[0].link).toBeUndefined()
  })
})
