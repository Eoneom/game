import { isStoredCounter } from '#core/objective/counter'
import { isSiteTypeCode } from '#core/site/constant/type'
import {
  isScheduledWorldEventCode,
  isStoryWorldEventCode,
} from '#core/world-event/constant/code'
import type {
  StoryEventDefinition,
  StoryEventText,
} from '#core/world-event/type/story-event'

/** What the validation checks a story pack against (relics, journal entries and quests of the other content). */
type StoryEventReferences = {
  relic_powers: Record<string, string[]>
  journal_entries: string[]
  quest_codes: string[]
}

const TITLE_MAX = 60
const BODY_MAX = 900

/**
 * Boot validation of `STORY_EVENTS` (slice 053): unique `story_` codes, known counters, world event codes, site types,
 * journal entries and quests, `relic` triggers naming an existing relic and one of its powers, texts within limits,
 * and no `after_event` cycle. Returns the problems found (empty = valid).
 */
export function storyEventProblems(
  events: StoryEventDefinition[],
  texts: Record<string, StoryEventText>,
  references: StoryEventReferences
): string[] {
  const problems: string[] = []
  const codes = new Set<string>()
  for (const event of events) {
    if (!isStoryWorldEventCode(event.code)) {
      problems.push(`${event.code}: code must start with story_`)
    }
    if (codes.has(event.code)) {
      problems.push(`duplicate story event ${event.code}`)
    }
    codes.add(event.code)
    const text = texts[event.code]
    if (!text) {
      problems.push(`${event.code}: missing text`)
    } else {
      if (text.title.length === 0 || text.title.length > TITLE_MAX) {
        problems.push(`${event.code}: title length`)
      }
      if (text.body.length === 0 || text.body.length > BODY_MAX) {
        problems.push(`${event.code}: body length`)
      }
    }
  }

  const isKnownEventCode = (code: string): boolean => isScheduledWorldEventCode(code) || codes.has(code)

  for (const event of events) {
    const trigger = event.trigger
    switch (trigger.kind) {
    case 'after_days':
      if (!(trigger.days > 0)) {
        problems.push(`${event.code}: after_days must be positive`)
      }
      break
    case 'server_counter':
      if (!isStoredCounter(trigger.counter)) {
        problems.push(`${event.code}: unknown counter ${trigger.counter}`)
      }
      if (!(trigger.total > 0)) {
        problems.push(`${event.code}: server_counter total must be positive`)
      }
      break
    case 'after_event':
      if (!isKnownEventCode(trigger.code)) {
        problems.push(`${event.code}: unknown event ${trigger.code}`)
      }
      break
    case 'relic': {
      const powers = references.relic_powers[trigger.relic_code]
      if (!powers) {
        problems.push(`${event.code}: unknown relic ${trigger.relic_code}`)
      } else if (!powers.includes(trigger.power_id)) {
        problems.push(`${event.code}: unknown power ${trigger.power_id} of ${trigger.relic_code}`)
      }
      break
    }
    case 'manual':
      break
    }
    for (const effect of event.effects) {
      switch (effect.kind) {
      case 'spawn_sites':
        if (!isSiteTypeCode(effect.site_type) || effect.count < 1) {
          problems.push(`${event.code}: invalid spawn_sites`)
        }
        break
      case 'start_world_event':
        if (!isKnownEventCode(effect.code) || effect.code === event.code) {
          problems.push(`${event.code}: unknown world event ${effect.code}`)
        }
        break
      case 'unlock_journal_entry':
        if (!references.journal_entries.includes(effect.entry_code)) {
          problems.push(`${event.code}: unknown journal entry ${effect.entry_code}`)
        }
        break
      case 'start_story_quest_for_all':
        if (!references.quest_codes.includes(effect.quest_code)) {
          problems.push(`${event.code}: unknown story quest ${effect.quest_code}`)
        }
        break
      }
    }
  }

  // `after_event` cycles between story events.
  const next = new Map<string, string | null>(events.map(event => [
    event.code,
    event.trigger.kind === 'after_event' ? event.trigger.code : null,
  ]))
  for (const event of events) {
    const seen = new Set<string>([ event.code ])
    let current = next.get(event.code) ?? null
    while (current !== null && next.has(current)) {
      if (seen.has(current)) {
        problems.push(`${event.code}: after_event cycle`)
        break
      }
      seen.add(current)
      current = next.get(current) ?? null
    }
  }

  return problems
}
