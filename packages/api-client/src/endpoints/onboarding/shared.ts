import type {
  DockEntryCode,
  TutorialOutcome,
  TutorialState,
} from '@server-core/onboarding/constant'
import type {
  OnboardingTutorial,
  OnboardingView,
} from '@server-core/onboarding/view'
import { GenericResponse } from '../../response'

export type { DockEntryCode, TutorialOutcome, TutorialState }

/** The onboarding read models live in the server core (slice 073). */
export type { OnboardingTutorial } from '@server-core/onboarding/view'

/** `GET /player/onboarding` (slice 066): the player, their tutorial and their revealed dock entries. */
export type OnboardingDataResponse = OnboardingView

export type OnboardingResponse = GenericResponse<OnboardingDataResponse>

/** `POST /player/onboarding/seen`: the entry's screen was opened. */
export interface OnboardingSeenRequest {
  entry: DockEntryCode
}

export interface OnboardingSeenDataResponse {
  entry: DockEntryCode
  /** `null` when the entry is not revealed (its screen was opened by URL). */
  seen_at: number | null
}

export type OnboardingSeenResponse = GenericResponse<OnboardingSeenDataResponse>

/** `POST /player/onboarding/tutorial`: completed or skipped, with the step shown (0–6). */
export interface OnboardingTutorialRequest {
  outcome: TutorialOutcome
  step: number
}

export type OnboardingTutorialResponse = GenericResponse<{ tutorial: OnboardingTutorial }>
