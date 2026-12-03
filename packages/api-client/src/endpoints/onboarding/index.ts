import { Fetcher } from '../../fetcher'
import {
  OnboardingResponse,
  OnboardingSeenRequest,
  OnboardingSeenResponse,
  OnboardingTutorialRequest,
  OnboardingTutorialResponse,
} from './shared'

/** First steps (slice 066): revealed dock entries, « Nouveau » tags and the tutorial. */
export class OnboardingEndpoint {
  private fetcher: Fetcher

  constructor({ fetcher }: { fetcher: Fetcher }) {
    this.fetcher = fetcher
  }

  /** Evaluates and stores new reveals, then answers the player, the tutorial and the revealed entries. */
  overview(token: string): Promise<OnboardingResponse> {
    return this.fetcher.get('/player/onboarding', { token })
  }

  /** Marks a revealed entry seen (« Nouveau » removed). Idempotent. */
  seen(token: string, body: OnboardingSeenRequest): Promise<OnboardingSeenResponse> {
    return this.fetcher.post('/player/onboarding/seen', {
      token,
      body,
    })
  }

  /** Closes a pending tutorial; later calls return the stored state. */
  closeTutorial(token: string, body: OnboardingTutorialRequest): Promise<OnboardingTutorialResponse> {
    return this.fetcher.post('/player/onboarding/tutorial', {
      token,
      body,
    })
  }
}
