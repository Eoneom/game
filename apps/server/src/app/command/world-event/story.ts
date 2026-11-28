import { Factory } from '#adapter/factory'
import { startStoryQuest } from '#app/command/objective/start-story-quest'
import { spawnSite } from '#app/command/site/spawn'
import {
  createWorldEventReport,
  scheduleTransitionsAfterCommit,
  storyText,
  worldEventScale,
} from '#app/command/world-event/shared'
import { createPlannedWorldEvent } from '#app/command/world-event/plan'
import { STORY_EVENTS } from '#content/world-events/story'
import type { RelicCode } from '#core/journal/constant/arc'
import type { StoredCounterCode } from '#core/objective/counter'
import { scaleWorldEventMs } from '#core/world-event/calendar'
import {
  isScheduledWorldEventCode,
  type StoryWorldEventCode,
} from '#core/world-event/constant/code'
import type { WorldEventRecord } from '#core/world-event/type'
import type { StoryEventDefinition } from '#core/world-event/type/story-event'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
/** A story event stays « en cours » this long (real time, scaled) so the banner and the page show it. */
const STORY_ACTIVE_MS = 12 * HOUR_MS

export const findStoryEvent = (code: string): StoryEventDefinition | undefined => STORY_EVENTS.find(event => event.code === code)

/**
 * Inserts a story event row (`kind = 'story'`), once per world (`ON CONFLICT DO NOTHING` on the story unique index),
 * announced at `at` and started after its announcement lead. Returns the row, `null` when it already fired.
 */
export async function fireStoryEvent({
  definition,
  at,
  source,
  created_by_player_id = null,
}: {
  definition: StoryEventDefinition
  at: number
  source: 'story' | 'admin'
  created_by_player_id?: string | null
}): Promise<WorldEventRecord | null> {
  const repository = Factory.getRepository()
  const scale = worldEventScale()
  const starts_at = at + scaleWorldEventMs(definition.announcement_lead_hours * HOUR_MS, scale)
  const event_id = await repository.world_event.createStory({
    kind: 'story',
    code: definition.code,
    status: 'scheduled',
    source,
    announce_at: at,
    starts_at,
    ends_at: starts_at + scaleWorldEventMs(STORY_ACTIVE_MS, scale),
    finished_at: null,
    region: null,
    point: null,
    params: {},
    state: {},
    created_by_player_id,
  })
  if (!event_id) {
    return null
  }
  const event = await repository.world_event.getById(event_id)
  if (event) {
    scheduleTransitionsAfterCommit(event)
  }
  return event
}

/**
 * `WorldEventService.triggerStory` (slice 053, called by slice 050 relic powers in the power's transaction): the story
 * event must have a `relic` trigger with the same relic and power; fires once per world.
 */
export async function triggerStoryEvent({
  code,
  relic_code,
  power_id,
  at,
}: {
  code: string
  relic_code: RelicCode
  power_id: string
  at: number
}): Promise<{ fired: boolean }> {
  const logger = Factory.getLogger('app:command:world-event:story')
  const definition = findStoryEvent(code)
  if (!definition || definition.trigger.kind !== 'relic' || definition.trigger.relic_code !== relic_code || definition.trigger.power_id !== power_id) {
    logger.warn('story trigger refused', {
      code,
      relic_code,
      power_id,
    })
    return { fired: false }
  }
  const event = await fireStoryEvent({
    definition,
    at,
    source: 'story',
  })
  return { fired: event !== null }
}

/** Story effects (slice 051 §8), applied once at the start, then a report with the full text to every human. */
export async function startStory({
  event,
  at,
}: {
  event: WorldEventRecord
  at: number
}): Promise<WorldEventRecord> {
  if (event.state.story_applied) {
    return event
  }
  const repository = Factory.getRepository()
  const logger = Factory.getLogger('app:command:world-event:story')
  const definition = findStoryEvent(event.code)
  const human_ids = await repository.world_event.listHumanPlayerIds()
  for (const effect of definition?.effects ?? []) {
    switch (effect.kind) {
    case 'spawn_sites':
      await spawnSite({
        type: effect.site_type,
        count: effect.count,
        region: effect.region,
        at,
      })
      break
    case 'unlock_journal_entry':
      await repository.journal.unlockWorldEntry({
        entry_code: effect.entry_code,
        world_event_id: event.id,
        unlocked_at: at,
      })
      break
    case 'start_story_quest_for_all':
      for (const player_id of human_ids) {
        try {
          await startStoryQuest({
            player_id,
            quest_code: effect.quest_code,
            at,
          })
        } catch (err) {
          logger.warn('story quest not started', {
            player_id,
            quest_code: effect.quest_code,
            err: (err as Error).message,
          })
        }
      }
      break
    case 'start_world_event':
      if (isScheduledWorldEventCode(effect.code)) {
        await createPlannedWorldEvent({
          code: effect.code,
          starts_at: at + scaleWorldEventMs(effect.delay_hours * HOUR_MS, worldEventScale()),
          at,
          source: 'story',
          params: effect.params,
        })
      } else {
        const next = findStoryEvent(effect.code)
        if (next) {
          await fireStoryEvent({
            definition: next,
            at: at + scaleWorldEventMs(effect.delay_hours * HOUR_MS, worldEventScale()),
            source: 'story',
          })
        }
      }
      break
    }
  }
  const text = storyText(event.code)
  if (text) {
    for (const player_id of human_ids) {
      await createWorldEventReport({
        player_id,
        world_event_id: event.id,
        at,
        coordinates: {
          x: 1,
          y: 1,
        },
        metadata: {
          kind: 'story',
          code: event.code,
          title: text.title,
          body: text.body,
        },
      })
    }
  }
  return {
    ...event,
    state: {
      ...event.state,
      story_applied: true,
    },
  }
}

/**
 * Story triggers of the tick (slice 053): `after_days` since the anchor (scaled), `server_counter` (one `SUM` per
 * distinct counter over human players) and `after_event`; `relic` and `manual` never fire here.
 */
export async function checkStoryTriggers({ at }: { at: number }): Promise<StoryWorldEventCode[]> {
  const repository = Factory.getRepository()
  const scale = worldEventScale()
  const fired_codes = new Set(await repository.world_event.listStoryCodes())
  const pending = STORY_EVENTS.filter(definition => !fired_codes.has(definition.code))
  if (pending.length === 0) {
    return []
  }
  const settings = await repository.world_event.getSettings()
  const counters = new Map<StoredCounterCode, number>()
  for (const definition of pending) {
    if (definition.trigger.kind === 'server_counter' && !counters.has(definition.trigger.counter)) {
      counters.set(definition.trigger.counter, await repository.world_event.sumCounter(definition.trigger.counter))
    }
  }
  const finished = pending.some(definition => definition.trigger.kind === 'after_event')
    ? await repository.world_event.lastFinishedAt()
    : {}
  const fired: StoryWorldEventCode[] = []
  for (const definition of pending) {
    const trigger = definition.trigger
    const due = (() => {
      switch (trigger.kind) {
      case 'after_days':
        return at >= settings.anchor_at + scaleWorldEventMs(trigger.days * DAY_MS, scale)
      case 'server_counter':
        return (counters.get(trigger.counter) ?? 0) >= trigger.total
      case 'after_event': {
        const finished_at = finished[trigger.code]
        return finished_at !== undefined && at >= finished_at + scaleWorldEventMs(trigger.delay_hours * HOUR_MS, scale)
      }
      default:
        return false
      }
    })()
    if (due && await fireStoryEvent({
      definition,
      at,
      source: 'story',
    })) {
      fired.push(definition.code)
    }
  }
  return fired
}
