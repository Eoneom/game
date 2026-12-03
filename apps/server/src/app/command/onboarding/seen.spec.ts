import { markDockEntrySeen } from '#app/command/onboarding/seen'
import {
  CREATED_AT,
  OnboardingWorld,
  PLAYER_ID
} from '#app/test-support/onboarding-world'
import { OnboardingError } from '#core/onboarding/error'

const AT = Date.UTC(2026, 11, 3, 10, 0)

describe('POST /player/onboarding/seen (slice 066)', () => {
  let world: OnboardingWorld

  beforeEach(() => {
    world = new OnboardingWorld().install()
    world.dock.set(PLAYER_ID, [
      {
        entry: 'technologies',
        revealed_at: AT - 1000,
        seen_at: null,
      } 
    ])
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('marks a revealed entry seen once and returns the stored time afterwards', async () => {
    expect(await markDockEntrySeen({
      player_id: PLAYER_ID,
      entry: 'technologies',
      at: AT,
    })).toEqual({
      entry: 'technologies',
      seen_at: AT,
    })
    expect(await markDockEntrySeen({
      player_id: PLAYER_ID,
      entry: 'technologies',
      at: AT + 5000,
    })).toEqual({
      entry: 'technologies',
      seen_at: AT,
    })
    expect(world.rows()[0].seen_at).toBe(AT)
  })

  it('answers null for an entry not revealed and stores nothing', async () => {
    expect(await markDockEntrySeen({
      player_id: PLAYER_ID,
      entry: 'exchange',
      at: AT,
    })).toEqual({
      entry: 'exchange',
      seen_at: null,
    })
    expect(world.rows()).toHaveLength(1)
  })

  it('answers the player creation time for an always-entry', async () => {
    expect(await markDockEntrySeen({
      player_id: PLAYER_ID,
      entry: 'buildings',
      at: AT,
    })).toEqual({
      entry: 'buildings',
      seen_at: CREATED_AT,
    })
  })

  it('refuses an unknown code', async () => {
    await expect(markDockEntrySeen({
      player_id: PLAYER_ID,
      entry: 'profile',
      at: AT,
    })).rejects.toThrow(OnboardingError.ENTRY_INVALID)
  })
})
