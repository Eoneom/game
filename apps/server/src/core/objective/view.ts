/** What the objective reads send (slice 052). Relative imports only: re-exported by the API client (slice 073). */
import type { Resource } from '../../shared/resource'
import type { BuildingCode } from '../building/constant/code'
import type { TechnologyCode } from '../technology/constant/code'
import type {
  AchievementCode,
  AchievementTier,
} from './constant/achievement'
import type { GuideStepCode } from './constant/guide'
import type {
  ObjectiveKind,
  ObjectiveStatus,
} from './type'

/** A building or technology the objective's condition names (slice 078). */
export type ObjectiveTargetView =
  | { kind: 'building', code: BuildingCode, level: number, reached: boolean }
  | { kind: 'technology', code: TechnologyCode, level: number, reached: boolean }

/** One objective of the player (slice 052). */
export interface ObjectiveView {
  id: string
  kind: ObjectiveKind
  /** Guide step / task / story quest code; `reward`: world event code. */
  code: string
  status: ObjectiveStatus
  /** `all` conditions: satisfied / total. */
  progress: { current: number, target: number }
  reward: Partial<Resource>
  /** Guide only: when « Passer cette étape » becomes available; null when the step cannot be skipped. */
  skippable_at: number | null
  /** Tasks: period end; reward rows: +14 days. */
  expires_at: number | null
  /** Guide: 1-based step index and total; story: order and chain length. */
  position: { index: number, total: number } | null
  chain_code: string | null
  /** When the objective became active (a Guide step completed at once shows « Déjà accompli ! »). */
  assigned_at: number
  completed_at: number | null
  claimed_at: number | null
  /** `reward` rows only: the world event they come from (slice 053). */
  world_event_id: string | null
  /** `story` rows only: French title and text from slice 051's server content, and the chain name when known. */
  story: { title: string, text: string, chain_title: string | null } | null
  /** Slice 078: in condition order; empty when the condition names none. */
  targets: ObjectiveTargetView[]
}

/** One earned tier of the owner's view. */
export interface OwnAchievementTier {
  tier: AchievementTier
  earned_at: number
  backfilled: boolean
}

/** `GET /objective/achievement`: every catalogue code, earned or not, private codes included. */
export interface OwnAchievementView {
  code: AchievementCode
  tiers: OwnAchievementTier[]
  /** Counter or metric value. */
  current: number
  next: { tier: AchievementTier, threshold: number } | null
}

/** `GET /objective` (slice 052): evaluates first, then the whole panel. */
export interface ObjectiveOverviewView {
  guide: {
    current: ObjectiveView | null
    /** Closed steps shown in « Étapes terminées » (steps skipped because their feature has not shipped are left out). */
    done: number
    total: number
    finished: boolean
    /** The closed steps counted by `done`, in line order. */
    closed: { code: GuideStepCode, status: 'claimed' | 'skipped' }[]
  }
  daily: { period_end: number, reroll_available: boolean, tasks: ObjectiveView[] }
  weekly: { period_end: number, tasks: ObjectiveView[] }
  /** Active and completed, then the last 20 claimed. */
  story: ObjectiveView[]
  /** Completed `reward` rows (slice 053). */
  rewards: ObjectiveView[]
  /** Left column badge. */
  claimable_count: number
}

/** `GET /objective/achievement` (slice 052): the owner's view, private codes and progress included. */
export interface OwnAchievementListView {
  title_code: AchievementCode | null
  achievements: OwnAchievementView[]
}
