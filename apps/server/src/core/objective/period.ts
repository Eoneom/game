import { TaskKind } from '#core/objective/type'

/** Task resets follow real time in this zone (not `GAME_TIME_SCALE`): daily at 04:00, weekly on Monday 04:00. */
const OBJECTIVE_TIME_ZONE = 'Europe/Paris'
const OBJECTIVE_RESET_HOUR = 4

const DAY_MS = 24 * 60 * 60 * 1000

type ObjectivePeriod = {
  /** `d:2026-11-27` (local date of the period start) or `w:2026-W48` (ISO week of its Monday). */
  key: string
  start: number
  end: number
}

const formatter = new Intl.DateTimeFormat('en-US', {
  timeZone: OBJECTIVE_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

type WallClock = { year: number, month: number, day: number, hour: number, minute: number, second: number }

function wallClock(at: number): WallClock {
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

/** Offset of the zone at `at`, in ms (local wall time − UTC). */
function zoneOffset(at: number): number {
  const clock = wallClock(at)
  const as_utc = Date.UTC(clock.year, clock.month - 1, clock.day, clock.hour, clock.minute, clock.second)
  return as_utc - Math.floor(at / 1000) * 1000
}

/** The instant of a local wall time in the zone (04:00 never falls in a DST gap there). */
function localToInstant(year: number, month: number, day: number, hour: number): number {
  const guess = Date.UTC(year, month - 1, day, hour)
  const first = guess - zoneOffset(guess)
  return guess - zoneOffset(first)
}

const pad = (value: number, length = 2): string => String(value).padStart(length, '0')

/** Local calendar date (UTC-based arithmetic on a date only) shifted by `days`. */
function shiftDate(year: number, month: number, day: number, days: number): { year: number, month: number, day: number } {
  const date = new Date(Date.UTC(year, month - 1, day + days))
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  }
}

/** ISO 8601 week-numbering year and week of a calendar date. */
function isoWeek(year: number, month: number, day: number): { year: number, week: number } {
  const date = new Date(Date.UTC(year, month - 1, day))
  const weekday = (date.getUTCDay() + 6) % 7
  date.setUTCDate(date.getUTCDate() - weekday + 3)
  const week_year = date.getUTCFullYear()
  const first_thursday = new Date(Date.UTC(week_year, 0, 4))
  const first_weekday = (first_thursday.getUTCDay() + 6) % 7
  first_thursday.setUTCDate(first_thursday.getUTCDate() - first_weekday + 3)
  return {
    year: week_year,
    week: 1 + Math.round((date.getTime() - first_thursday.getTime()) / (7 * DAY_MS)),
  }
}

/** The daily or weekly task period containing `at` (DST-safe, `Europe/Paris`, resets at 04:00). */
export function objectivePeriod({
  at,
  kind,
}: {
  at: number
  kind: TaskKind
}): ObjectivePeriod {
  const clock = wallClock(at)
  // Before 04:00 the period started the previous day.
  const day = clock.hour < OBJECTIVE_RESET_HOUR
    ? shiftDate(clock.year, clock.month, clock.day, -1)
    : {
      year: clock.year,
      month: clock.month,
      day: clock.day,
    }

  if (kind === 'daily') {
    const next = shiftDate(day.year, day.month, day.day, 1)
    return {
      key: `d:${day.year}-${pad(day.month)}-${pad(day.day)}`,
      start: localToInstant(day.year, day.month, day.day, OBJECTIVE_RESET_HOUR),
      end: localToInstant(next.year, next.month, next.day, OBJECTIVE_RESET_HOUR),
    }
  }

  const weekday = (new Date(Date.UTC(day.year, day.month - 1, day.day)).getUTCDay() + 6) % 7
  const monday = shiftDate(day.year, day.month, day.day, -weekday)
  const next_monday = shiftDate(monday.year, monday.month, monday.day, 7)
  const week = isoWeek(monday.year, monday.month, monday.day)
  return {
    key: `w:${week.year}-W${pad(week.week)}`,
    start: localToInstant(monday.year, monday.month, monday.day, OBJECTIVE_RESET_HOUR),
    end: localToInstant(next_monday.year, next_monday.month, next_monday.day, OBJECTIVE_RESET_HOUR),
  }
}
