import {
  HORDE_START_HOUR,
  HORDE_WAVE_INTERVAL_MS,
  QUIET_END_HOUR,
  QUIET_START_HOUR,
  WORLD_EVENT_CALENDAR,
  WORLD_EVENT_TIME_ZONE,
} from '#core/world-event/constant/rules'
import type { ScheduledWorldEventCode } from '#core/world-event/constant/code'

/** FNV-1a 32-bit hash: the deterministic seed of jitters, origins and staggers. */
const hashString = (text: string): number => {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** Uniform in [0, 1) from a key (mulberry32 step over the hash). */
export const seededUnit = (key: string): number => {
  let t = (hashString(key) + 0x6d2b79f5) >>> 0
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** A real-time duration divided by `GAME_TIME_SCALE` (at least 1 ms; 0 stays 0). */
export const scaleWorldEventMs = (ms: number, scale: number): number => ms <= 0 ? 0 : Math.max(1, Math.ceil(ms / scale))

const formatter = new Intl.DateTimeFormat('en-US', {
  timeZone: WORLD_EVENT_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

type WallClock = { year: number, month: number, day: number, hour: number, minute: number, second: number }

const wallClock = (at: number): WallClock => {
  const parts = Object.fromEntries(formatter.formatToParts(new Date(at)).map(part => [
    part.type,
    part.value,
  ]))
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  }
}

const zoneOffset = (at: number): number => {
  const clock = wallClock(at)
  return Date.UTC(clock.year, clock.month - 1, clock.day, clock.hour, clock.minute, clock.second) - Math.floor(at / 1000) * 1000
}

/** Instant of a local wall time in Europe/Paris (the hours used here never fall in a DST gap). */
const localToInstant = (year: number, month: number, day: number, hour: number): number => {
  const guess = Date.UTC(year, month - 1, day, hour)
  const first = guess - zoneOffset(guess)
  return guess - zoneOffset(first)
}

/** Local hour (fractional) in Europe/Paris. */
export const parisHour = (at: number): number => {
  const clock = wallClock(at)
  return clock.hour + clock.minute / 60 + clock.second / 3600
}

/**
 * Quiet hours (`gameTimeScale = 1` only): a start is moved to the next 10:00–22:00 window in Europe/Paris, a horde to
 * the next 18:00. Other scales keep `at`.
 */
export const applyQuietHours = ({
  at,
  code,
  scale,
}: {
  at: number
  code: ScheduledWorldEventCode
  scale: number
}): number => {
  if (scale !== 1) {
    return at
  }
  const clock = wallClock(at)
  if (code === 'ash_night') {
    const today = localToInstant(clock.year, clock.month, clock.day, HORDE_START_HOUR)
    if (today >= at) {
      return today
    }
    const next = new Date(Date.UTC(clock.year, clock.month - 1, clock.day + 1))
    return localToInstant(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), HORDE_START_HOUR)
  }
  const hour = parisHour(at)
  if (hour >= QUIET_START_HOUR && hour < QUIET_END_HOUR) {
    return at
  }
  if (hour < QUIET_START_HOUR) {
    return localToInstant(clock.year, clock.month, clock.day, QUIET_START_HOUR)
  }
  const next = new Date(Date.UTC(clock.year, clock.month - 1, clock.day + 1))
  return localToInstant(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), QUIET_START_HOUR)
}

/** Deterministic jitter in [−jitter, +jitter], seeded by `hash(code + previous starts_at)`. */
export const calendarJitter = ({
  code,
  previous_starts_at,
  jitter_ms,
}: {
  code: ScheduledWorldEventCode
  previous_starts_at: number
  jitter_ms: number
}): number => {
  if (jitter_ms <= 0) {
    return 0
  }
  return Math.round((seededUnit(`${code}:${previous_starts_at}`) * 2 - 1) * jitter_ms)
}

type PlannedTimes = { announce_at: number, starts_at: number, ends_at: number }

/** Announcement, start and end of an event of `code` starting at `starts_at` (durations scaled). */
export const timesFromStart = ({
  code,
  starts_at,
  scale,
  duration_ms,
  announce_lead_ms,
}: {
  code: ScheduledWorldEventCode
  starts_at: number
  scale: number
  /** Real-time duration; the calendar default when omitted. */
  duration_ms?: number
  /** Real-time lead; the calendar default when omitted. */
  announce_lead_ms?: number
}): PlannedTimes => {
  const rule = WORLD_EVENT_CALENDAR[code]
  return {
    announce_at: starts_at - scaleWorldEventMs(announce_lead_ms ?? rule.announce_lead_ms, scale),
    starts_at,
    ends_at: starts_at + scaleWorldEventMs(duration_ms ?? rule.duration_ms, scale),
  }
}

/**
 * Next planned start of `code`: the interval (scaled, with jitter) after the previous start of the same code, or the
 * « first one after anchor » delay from the anchor; never before `now` + lead; moved into quiet hours at scale 1.
 */
export const planNextStart = ({
  code,
  previous_starts_at,
  anchor_at,
  now,
  scale,
}: {
  code: ScheduledWorldEventCode
  previous_starts_at: number | null
  anchor_at: number
  now: number
  scale: number
}): PlannedTimes => {
  const rule = WORLD_EVENT_CALENDAR[code]
  const base = previous_starts_at ?? anchor_at
  const interval = previous_starts_at === null ? rule.first_after_anchor_ms : rule.interval_ms
  const jitter = calendarJitter({
    code,
    previous_starts_at: base,
    jitter_ms: rule.jitter_ms,
  })
  const earliest = now + scaleWorldEventMs(rule.announce_lead_ms, scale)
  const wanted = Math.max(earliest, base + scaleWorldEventMs(interval + jitter, scale))
  return timesFromStart({
    code,
    starts_at: applyQuietHours({
      at: wanted,
      code,
      scale,
    }),
    scale,
  })
}

/** Horde duration: a multiple of 6 h within 24–48 h (real time, before scaling). */
export const normalizeHordeDuration = (duration_ms: number): number => {
  const rule = WORLD_EVENT_CALENDAR.ash_night
  const clamped = Math.min(rule.max_duration_ms, Math.max(rule.min_duration_ms, duration_ms))
  return Math.round(clamped / HORDE_WAVE_INTERVAL_MS) * HORDE_WAVE_INTERVAL_MS
}

/** Two time windows overlap. */
export const windowsOverlap = (a: { starts_at: number, ends_at: number }, b: { starts_at: number, ends_at: number }): boolean => a.starts_at < b.ends_at && b.starts_at < a.ends_at
