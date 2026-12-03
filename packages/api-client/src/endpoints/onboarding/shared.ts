import type {
  DockEntryCode,
  TutorialOutcome,
  TutorialState,
} from '@server-core/onboarding/constant'
import { GenericResponse } from '../../response'

export type { DockEntryCode, TutorialOutcome, TutorialState }

/** The tutorial « Premiers pas » of the player (slice 066). */
export interface OnboardingTutorial {
  state: TutorialState
  closed_at: number | null
  /** Step shown when it ended (0 = none could be shown), `null` while pending or for alpha players. */
  closed_step: number | null
}

/** `GET /player/onboarding` (slice 066): the player, their tutorial and their revealed dock entries. */
export interface OnboardingDataResponse {
  player: { id: string, name: string }
  tutorial: OnboardingTutorial
  /** Revealed entries only, in dock order. Always-entries come with `revealed_at` = player creation and `seen: true`. */
  dock: { entry: DockEntryCode, revealed_at: number, seen: boolean }[]
}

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
