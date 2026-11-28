/** World event kinds and codes (slice 053). Relative imports only: shared with the API client. */
export const WORLD_EVENT_KINDS = [
  'horde',
  'environment',
  'opportunity',
  'story',
] as const

export type WorldEventKind = typeof WORLD_EVENT_KINDS[number]

/** The scheduled (non-story) codes, in calendar order. */
export const SCHEDULED_WORLD_EVENT_CODES = [
  'ash_night',
  'radioactive_storm',
  'mist',
  'merchant_caravan',
  'crashed_convoy',
  'relic_surfacing',
] as const

export type ScheduledWorldEventCode = typeof SCHEDULED_WORLD_EVENT_CODES[number]

/** Story codes come from slice 051's `STORY_EVENTS` and always start with `story_`. */
export type StoryWorldEventCode = `story_${string}`

export type WorldEventCode = ScheduledWorldEventCode | StoryWorldEventCode

/** `scheduled` never leaves the server. */
export type WorldEventStatus = 'scheduled' | 'announced' | 'active' | 'finished' | 'cancelled'

export type WorldEventSource = 'scheduler' | 'admin' | 'story'

export const WORLD_EVENT_KIND_BY_CODE: Record<ScheduledWorldEventCode, WorldEventKind> = {
  ash_night: 'horde',
  radioactive_storm: 'environment',
  mist: 'environment',
  merchant_caravan: 'opportunity',
  crashed_convoy: 'opportunity',
  relic_surfacing: 'opportunity',
}

export const isScheduledWorldEventCode = (value: unknown): value is ScheduledWorldEventCode => typeof value === 'string' && (SCHEDULED_WORLD_EVENT_CODES as readonly string[]).includes(value)

export const isStoryWorldEventCode = (value: unknown): value is StoryWorldEventCode => typeof value === 'string' && value.startsWith('story_') && value.length > 'story_'.length

export const worldEventKindOf = (code: WorldEventCode): WorldEventKind => isScheduledWorldEventCode(code) ? WORLD_EVENT_KIND_BY_CODE[code] : 'story'
