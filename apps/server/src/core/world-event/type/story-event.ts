import type { RelicCode } from '#core/journal/constant/arc'
import type { StoredCounterCode } from '#core/objective/counter'
import type { SiteTypeCode } from '#core/site/constant/type'
import type { Coordinates } from '#core/world/value/coordinates'
import type { WorldEventCode } from '#core/world-event/constant/code'

/**
 * An authored story world event (slice 053 « Story events », content in slice 051 `#content/world-events/story`).
 * Fires once per world.
 */
export interface StoryEventDefinition {
  /** Unique, e.g. `story_first_ruins`. */
  code: `story_${string}`
  trigger:
    /** Days since `world_event_settings.anchor_at` (scaled by `GAME_TIME_SCALE`). */
    | { kind: 'after_days', days: number }
    /** Σ `player_counter` over human players (slice 052; battle counts are not available). */
    | { kind: 'server_counter', counter: StoredCounterCode, total: number }
    /** After another story or world event finished. */
    | { kind: 'after_event', code: WorldEventCode, delay_hours: number }
    /** Fired by `WorldEventService.triggerStory` from a relic power (slice 050), never by the tick. */
    | { kind: 'relic', relic_code: RelicCode, power_id: string }
    /** Admin only. */
    | { kind: 'manual' }
  announcement_lead_hours: 0 | 1
  effects: StoryEventEffect[]
}

export type StoryEventEffect =
  /** Slice 052 `startStoryQuest` for every human player. */
  | { kind: 'start_story_quest_for_all', quest_code: string }
  /** Slice 049 `spawnSite({ type: site_type, count, region })`. */
  | { kind: 'spawn_sites', site_type: SiteTypeCode, count: number, region?: { center: Coordinates, radius: number } }
  | { kind: 'start_world_event', code: WorldEventCode, delay_hours: number, params?: Record<string, unknown> }
  /** Slice 049 shared « Chroniques du monde » entry, visible to all. */
  | { kind: 'unlock_journal_entry', entry_code: string }

/** French title and body of a story event (slice 051, served in `WorldEventView.story`). */
export type StoryEventText = { title: string, body: string }
