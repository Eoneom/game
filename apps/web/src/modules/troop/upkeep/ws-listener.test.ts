import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { AppEvent, type UpkeepUpdatedPayload } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (payload: unknown) => void>(),
  invalidateQueries: vi.fn(),
}))

vi.mock('#helpers/websocket', () => ({ wsClient: { on: (event: string, handler: (payload: unknown) => void) => mocks.handlers.set(event, handler) } }))
vi.mock('#helpers/query-client', () => ({ queryClient: { invalidateQueries: mocks.invalidateQueries } }))

import { registerUpkeepWsListeners, upkeepRadio } from '#troop/upkeep/ws-listener'
import { upkeepKeys } from '#troop/upkeep/hooks'
import { reportKeys } from '#communication/report/hooks'
import { resetRadio, useRadioMessages } from '#ui/radio/store'
import { writeStoredLocation } from '#location/storage'

const radio = () => renderHook(() => useRadioMessages()).result.current
const invalidated = () => mocks.invalidateQueries.mock.calls.map(([ { queryKey } ]) => queryKey)

const payload = (overrides: Partial<UpkeepUpdatedPayload> = {}): UpkeepUpdatedPayload => ({
  status: 'fed',
  rate_per_hour: 12_000,
  share: 0.3,
  deserted: 0,
  alert: null,
  report_id: null,
  reserves_hours: null,
  ...overrides,
})

describe('upkeep websocket listener (slice 077 §7)', () => {
  beforeAll(() => registerUpkeepWsListeners())

  afterEach(() => {
    resetRadio()
    mocks.invalidateQueries.mockReset()
    window.localStorage.clear()
  })

  it('words each notice as §7 asks', () => {
    expect(upkeepRadio(payload({ alert: 'charged' }))).toMatchObject({ channel: 'info', text: expect.stringMatching(/^Entretien des troupes : vos villes nourrissent désormais l'armée \(−12\sk champignons?\/h\)\.$/u) })
    expect(upkeepRadio(payload({ alert: 'low_reserves', reserves_hours: 12.4 }))).toMatchObject({ channel: 'alerte', text: 'Vivres : vos réserves de champignons tiendront encore 12 h.' })
    expect(upkeepRadio(payload({ alert: 'shortage' }))).toMatchObject({ channel: 'alerte', text: 'Pénurie de vivres : l\'entretien n\'est plus payé. Premières désertions dans 6 h.' })
    expect(upkeepRadio(payload({ alert: 'desertion', deserted: 40 }))).toMatchObject({ channel: 'alerte', text: 'Désertions : 40 unités ont quitté vos rangs faute de vivres.' })
    expect(upkeepRadio(payload({ alert: 'desertion', deserted: 1 }))?.text).toBe('Désertions : 1 unité a quitté vos rangs faute de vivres.')
    expect(upkeepRadio(payload({ alert: 'restored' }))).toMatchObject({ channel: 'rapport', text: 'Ravitaillement rétabli : vos troupes sont de nouveau nourries.' })
    expect(upkeepRadio(payload())).toBeNull()
  })

  it('refreshes the upkeep and the cities on every tick, without a radio line', () => {
    mocks.handlers.get(AppEvent.UpkeepUpdated)?.(payload())
    expect(invalidated()).toContainEqual(upkeepKeys.view)
    expect(invalidated()).toContainEqual([ 'city' ])
    expect(invalidated()).not.toContainEqual([ 'troops' ])
    expect(radio()).toHaveLength(0)
  })

  it('refreshes the garrisons and reports after desertions, and opens the troop page', () => {
    writeStoredLocation({ kind: 'city', id: 'c1' })
    mocks.handlers.get(AppEvent.UpkeepUpdated)?.(payload({ status: 'desertion', alert: 'desertion', deserted: 40, report_id: 'r1' }))
    expect(invalidated()).toContainEqual([ 'troops' ])
    expect(invalidated()).toContainEqual(reportKeys.unreadCount)
    expect(radio()[0]).toMatchObject({ channel: 'alerte', link: { to: '/city/c1/base/troop' } })
  })

  it('opens the outpost troop page from an outpost', () => {
    writeStoredLocation({ kind: 'outpost', id: 'o1' })
    mocks.handlers.get(AppEvent.UpkeepUpdated)?.(payload({ alert: 'restored' }))
    expect(radio()[0]).toMatchObject({ link: { to: '/outpost/o1/troop' } })
  })
})
