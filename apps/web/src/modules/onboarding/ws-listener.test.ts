import { describe, expect, it, vi } from 'vitest'
import { AppEvent } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({ on: vi.fn(), invalidateQueries: vi.fn() }))
vi.mock('#helpers/websocket', () => ({ wsClient: { on: mocks.on } }))
vi.mock('#helpers/query-client', () => ({ queryClient: { invalidateQueries: mocks.invalidateQueries } }))

import { ONBOARDING_REFRESH_EVENTS, registerOnboardingWsListeners } from '#onboarding/ws-listener'

describe('onboarding ws listener (slice 066)', () => {
  it('refetches the onboarding state on every event that can reveal an entry', () => {
    registerOnboardingWsListeners()
    const events = mocks.on.mock.calls.map(([ event ]) => event)
    expect(events).toEqual([ ...ONBOARDING_REFRESH_EVENTS ])
    expect(events).toEqual(expect.arrayContaining([
      AppEvent.BuildingUpgradeFinished,
      AppEvent.TechnologyResearchFinished,
      AppEvent.MailReceived,
      AppEvent.AllianceJoined,
      AppEvent.ObjectiveUpdated,
    ]))
    for (const [ , handler ] of mocks.on.mock.calls) handler()
    expect(mocks.invalidateQueries).toHaveBeenCalledTimes(events.length)
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: [ 'onboarding' ] })
  })
})
