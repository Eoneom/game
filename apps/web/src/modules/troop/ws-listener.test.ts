import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { AppEvent, type InterceptionUpdatedEventPayload } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (payload: unknown) => void>(),
  invalidateQueries: vi.fn(),
}))

vi.mock('#helpers/websocket', () => ({ wsClient: { on: (event: string, handler: (payload: unknown) => void) => mocks.handlers.set(event, handler) } }))
vi.mock('#helpers/query-client', () => ({ queryClient: { invalidateQueries: mocks.invalidateQueries } }))

import { INTERCEPTION_MISSED_RADIO, registerTroopWsListeners } from '#troop/ws-listener'
import { troopKeys } from '#troop/hooks'
import { postKeys } from '#movement/post/hooks'
import { resetRadio, useRadioMessages } from '#ui/radio/store'

const radio = () => renderHook(() => useRadioMessages()).result.current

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
})
