/**
 * Game clock of the HUD (slice 057 §4): server time (Paris) and the countdown to the daily reset at 04:00 Paris, when
 * Tasks are drawn and Guild boosts fade one step (slices 052, 056).
 */

const PARIS = 'Europe/Paris'
const DAILY_RESET_HOUR = 4

const wallClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: PARIS,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

/** Paris wall clock minus UTC at `at`, in ms (+1 h in winter, +2 h in summer). */
const parisOffsetMs = (at: number): number => {
  const parts = Object.fromEntries(wallClock.formatToParts(new Date(at)).map(part => [ part.type, part.value ]))
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second))
  return asUtc - (at - (((at % 1000) + 1000) % 1000))
}

/** Next 04:00 in Paris strictly after `now` (ms). */
export const nextDailyResetAt = (now: number, hour = DAILY_RESET_HOUR): number => {
  const wall = new Date(now + parisOffsetMs(now))
  for (const dayShift of [ 0, 1, 2 ]) {
    const wallTarget = Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate() + dayShift, hour)
    // The offset of the target itself (a daylight saving change may lie between now and then).
    const guess = wallTarget - parisOffsetMs(wallTarget)
    const at = wallTarget - parisOffsetMs(guess)
    if (at > now) return at
  }
  return now + 86_400_000
}

const parisTime = new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS, hour: '2-digit', minute: '2-digit' })

/** « 12:04 », Paris time. */
export const formatParisTime = (now: number): string => parisTime.format(new Date(now))

const pad = (value: number) => String(value).padStart(2, '0')

/** « 15:56 » (hours:minutes) until the reset; « 0:42 » in the last hour. */
export const formatResetCountdown = (ms: number): string => {
  const minutes = Math.max(0, Math.ceil(ms / 60_000))
  return `${Math.floor(minutes / 60)}:${pad(minutes % 60)}`
}
