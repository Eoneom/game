/** What the onboarding reads send (slice 066). Relative imports only: re-exported by the API client (slice 073). */
import type {
  DockEntryCode,
  TutorialState,
} from './constant'

/** The tutorial « Premiers pas » of the player (slice 066). */
export interface OnboardingTutorial {
  state: TutorialState
  closed_at: number | null
  /** Step shown when it ended (0 = none could be shown), `null` while pending or for alpha players. */
  closed_step: number | null
}

/** `GET /player/onboarding` (slice 066): the player, their tutorial and their revealed dock entries. */
export interface OnboardingView {
  player: { id: string, name: string }
  tutorial: OnboardingTutorial
  /** Revealed entries only, in dock order. Always-entries come with `revealed_at` = player creation and `seen: true`. */
  dock: { entry: DockEntryCode, revealed_at: number, seen: boolean }[]
}
