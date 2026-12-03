import { closeTutorial } from '#app/command/onboarding/tutorial'
import {
  OnboardingWorld,
  OTHER_PLAYER_ID,
  PLAYER_ID
} from '#app/test-support/onboarding-world'
import { OnboardingError } from '#core/onboarding/error'

const AT = Date.UTC(2026, 11, 3, 10, 0)

describe('POST /player/onboarding/tutorial (slice 066)', () => {
  beforeEach(() => {
    new OnboardingWorld().install()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('closes a pending tutorial as skipped with its step and time, then answers the stored state unchanged', async () => {
    expect(await closeTutorial({
      player_id: PLAYER_ID,
      outcome: 'skipped',
      step: 3,
      at: AT,
    })).toEqual({
      tutorial: {
        state: 'skipped',
        closed_at: AT,
        closed_step: 3,
      },
    })
    expect(await closeTutorial({
      player_id: PLAYER_ID,
      outcome: 'completed',
      step: 6,
      at: AT + 1000,
    })).toEqual({
      tutorial: {
        state: 'skipped',
        closed_at: AT,
        closed_step: 3,
      },
    })
  })

  it('closes as completed', async () => {
    expect((await closeTutorial({
      player_id: PLAYER_ID,
      outcome: 'completed',
      step: 6,
      at: AT,
    })).tutorial).toEqual({
      state: 'completed',
      closed_at: AT,
      closed_step: 6,
    })
  })

  it('leaves an alpha player\'s preexisting state unchanged', async () => {
    expect((await closeTutorial({
      player_id: OTHER_PLAYER_ID,
      outcome: 'completed',
      step: 6,
      at: AT,
    })).tutorial).toEqual({
      state: 'preexisting',
      closed_at: null,
      closed_step: null,
    })
  })

  it('refuses a bad outcome or step', async () => {
    await expect(closeTutorial({
      player_id: PLAYER_ID,
      outcome: 'done',
      step: 1,
      at: AT,
    })).rejects.toThrow(OnboardingError.TUTORIAL_OUTCOME_INVALID)
    await expect(closeTutorial({
      player_id: PLAYER_ID,
      outcome: 'skipped',
      step: -1,
      at: AT,
    })).rejects.toThrow(OnboardingError.TUTORIAL_STEP_INVALID)
  })
})
