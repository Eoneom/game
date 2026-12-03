import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppEvent, TerritoryError, type TerritoryPassageEventPayload } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (payload: unknown) => void>(),
  invalidateQueries: vi.fn(),
  territoryPassage: vi.fn(),
}))

vi.mock('#helpers/websocket', () => ({ wsClient: { on: (event: string, handler: (payload: unknown) => void) => mocks.handlers.set(event, handler) } }))
vi.mock('#helpers/query-client', () => ({ queryClient: { invalidateQueries: mocks.invalidateQueries } }))
vi.mock('#helpers/api', () => ({ client: { world: { territoryPassage: mocks.territoryPassage } } }))

import { isPassageGone, resetPassageGone, territoryKeyIntersects, territoryKeys } from '#territory/hooks'
import { registerTerritoryWsListeners } from '#territory/ws-listener'
import { resetRadio, useRadioMessages } from '#ui/radio/store'
import { renderHook } from '@testing-library/react'

const radio = () => renderHook(() => useRadioMessages()).result.current

const passage = (overrides: Partial<TerritoryPassageEventPayload> = {}): TerritoryPassageEventPayload => ({
  player_id: 'me',
  report_id: 'r1',
  movement_id: 'm1',
  mover: { id: 'p2', name: 'Bob', alliance_tag: 'TAG' },
  action: 'attack',
  entry_at: new Date(2026, 11, 3, 14, 2).getTime(),
  passage_count: 1,
  grouped: false,
  ...overrides,
})

describe('territory websocket listeners (slice 065)', () => {
  beforeEach(() => {
    registerTerritoryWsListeners()
    window.localStorage.setItem('token', 'tok')
  })

  afterEach(() => {
    resetRadio()
    resetPassageGone()
    mocks.invalidateQueries.mockReset()
    mocks.territoryPassage.mockReset()
    window.localStorage.clear()
  })

  it('pushes an ALERTE with « Lire » to the report, and refreshes the reports', () => {
    mocks.handlers.get(AppEvent.TerritoryPassage)?.(passage())
    const [ message ] = radio()
    expect(message).toMatchObject({
      channel: 'alerte',
      text: 'Passage hostile sur votre territoire : [TAG] Bob — Attaque, 14:02',
      action: 'Lire',
      link: { to: '/inbox/report', search: { detail: 'report:r1' } },
      extra: { label: 'Voir sur la carte' },
    })
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: [ 'reports' ] })
  })

  it('groups passages of the same report in place', () => {
    mocks.handlers.get(AppEvent.TerritoryPassage)?.(passage())
    mocks.handlers.get(AppEvent.TerritoryPassage)?.(passage({ movement_id: 'm3', passage_count: 3, grouped: true }))
    const messages = radio()
    expect(messages).toHaveLength(1)
    expect(messages[0].text).toBe('Passage hostile sur votre territoire : [TAG] Bob — 3 passages')
    // Another report is another message.
    mocks.handlers.get(AppEvent.TerritoryPassage)?.(passage({ report_id: 'r2', movement_id: 'm9' }))
    expect(radio()).toHaveLength(2)
  })

  it('centres the map on the movement with « Voir sur la carte »', async () => {
    mocks.territoryPassage.mockResolvedValue({ status: 'ok', data: { coordinates: { x: 12, y: 7 } } })
    mocks.handlers.get(AppEvent.TerritoryPassage)?.(passage())
    const showOnMap = vi.fn()
    await radio()[0].extra?.run({ showOnMap })
    expect(mocks.territoryPassage).toHaveBeenCalledWith('tok', 'm1')
    expect(showOnMap).toHaveBeenCalledWith({ x: 12, y: 7 })
    expect(radio()[0].extra?.disabled_reason).toBeUndefined()
  })

  it('turns « Voir sur la carte » disabled once the movement left the land', async () => {
    mocks.territoryPassage.mockResolvedValue({ status: 'nok', error_code: TerritoryError.PASSAGE_NOT_VISIBLE })
    mocks.handlers.get(AppEvent.TerritoryPassage)?.(passage())
    const showOnMap = vi.fn()
    await radio()[0].extra?.run({ showOnMap })
    expect(showOnMap).not.toHaveBeenCalled()
    expect(radio()[0].extra?.disabled_reason).toBe('Ce mouvement a quitté votre territoire')
    expect(isPassageGone('m1')).toBe(true)
  })

  it('refreshes the territory reads that meet the changed bounds, and the wizard cell reads', () => {
    mocks.handlers.get(AppEvent.WorldTerritoryUpdated)?.({ min_x: 10, max_x: 20, min_y: 10, max_y: 20 })
    const predicate = mocks.invalidateQueries.mock.calls[0][0].predicate as (query: { queryKey: readonly unknown[] }) => boolean
    expect(predicate({ queryKey: territoryKeys.in({ min_x: 15, max_x: 40, min_y: 1, max_y: 12 }) })).toBe(true)
    expect(predicate({ queryKey: territoryKeys.in({ min_x: 21, max_x: 40, min_y: 1, max_y: 40 }) })).toBe(false)
    expect(predicate({ queryKey: [ 'world', 'cells' ] })).toBe(false)
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: [ 'world', 'destination-info' ] })
  })

  it('reads a key without bounds as touching every change', () => {
    expect(territoryKeyIntersects(territoryKeys.all, { min_x: 1, max_x: 2, min_y: 1, max_y: 2 })).toBe(true)
    expect(territoryKeyIntersects([ 'reports' ], { min_x: 1, max_x: 2, min_y: 1, max_y: 2 })).toBe(false)
  })
})
