import type { StoryEventDefinition } from '#core/world-event/type/story-event'

/**
 * Story world events (slice 051 §8, engine of slice 053): each fires once per world, is announced to everyone and
 * unlocks one « Chroniques du monde » entry of the Journal (`frag.world.<n>`, slice 049). `relic` triggers are fired by
 * slice 050 relic powers through `WorldEventService.triggerStory`, never by the tick. Thresholds assume a few dozen
 * active players (to tune).
 */
export const STORY_EVENTS: StoryEventDefinition[] = [
  {
    code: 'story_first_ruins',
    trigger: {
      kind: 'after_days',
      days: 3,
    },
    announcement_lead_hours: 0,
    effects: [
      {
        kind: 'spawn_sites',
        site_type: 'laboratory',
        count: 6,
      },
      {
        kind: 'unlock_journal_entry',
        entry_code: 'frag.world.1',
      },
    ],
  },
  {
    code: 'story_emergency_broadcast',
    trigger: {
      kind: 'server_counter',
      counter: 'fragments_found',
      total: 300,
    },
    announcement_lead_hours: 0,
    effects: [
      {
        kind: 'unlock_journal_entry',
        entry_code: 'frag.world.2',
      },
      {
        kind: 'spawn_sites',
        site_type: 'tower',
        count: 4,
      },
    ],
  },
  {
    code: 'story_ash_bells',
    trigger: {
      kind: 'server_counter',
      counter: 'site_events_resolved',
      total: 1000,
    },
    announcement_lead_hours: 1,
    effects: [
      {
        kind: 'unlock_journal_entry',
        entry_code: 'frag.world.3',
      },
      {
        kind: 'spawn_sites',
        site_type: 'ash_altar',
        count: 4,
      },
      {
        kind: 'start_world_event',
        code: 'ash_night',
        delay_hours: 48,
      },
    ],
  },
  {
    code: 'story_resonance',
    trigger: {
      kind: 'relic',
      relic_code: 'ostrel_prism',
      power_id: 'prism.resonance',
    },
    announcement_lead_hours: 0,
    effects: [
      {
        kind: 'unlock_journal_entry',
        entry_code: 'frag.world.4',
      },
      {
        kind: 'spawn_sites',
        site_type: 'laboratory',
        count: 3,
      },
    ],
  },
  {
    code: 'story_gaze',
    trigger: {
      kind: 'relic',
      relic_code: 'varga_eye',
      power_id: 'eye.gaze_back',
    },
    announcement_lead_hours: 0,
    effects: [
      {
        kind: 'unlock_journal_entry',
        entry_code: 'frag.world.5',
      },
      {
        kind: 'start_world_event',
        code: 'mist',
        delay_hours: 1,
      },
    ],
  },
]
