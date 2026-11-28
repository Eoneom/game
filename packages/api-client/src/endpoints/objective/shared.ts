import type {
  ObjectiveKind,
  ObjectiveStatus
} from '@server-core/objective/type'
import type {
  AchievementCode,
  AchievementTier
} from '@server-core/objective/constant/achievement'
import { Resource } from '../shared/resource'

export type {
  ObjectiveKind,
  ObjectiveStatus
} from '@server-core/objective/type'
export type { GuideStepCode } from '@server-core/objective/constant/guide'
export type { TaskCode } from '@server-core/objective/constant/task'
export type { CounterCode } from '@server-core/objective/counter'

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
