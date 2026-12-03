import { describe, expect, it } from 'vitest'

import { formatParisTime, formatResetCountdown, nextDailyResetAt } from '#ui/shell/clock'

describe('HUD clock (slice 057)', () => {
  it('finds the next 04:00 in Paris in winter (UTC+1) and in summer (UTC+2)', () => {
    // 28 Nov 2026 12:00 UTC = 13:00 Paris → 29 Nov 04:00 Paris = 03:00 UTC.
    expect(nextDailyResetAt(Date.UTC(2026, 10, 28, 12))).toBe(Date.UTC(2026, 10, 29, 3))
    // 15 Jul 2026 01:00 UTC = 03:00 Paris → same day 04:00 Paris = 02:00 UTC.
    expect(nextDailyResetAt(Date.UTC(2026, 6, 15, 1))).toBe(Date.UTC(2026, 6, 15, 2))
    // Exactly at the reset: the next one.
    expect(nextDailyResetAt(Date.UTC(2026, 10, 29, 3))).toBe(Date.UTC(2026, 10, 30, 3))
  })

  it('crosses the daylight saving change', () => {
    // 28 Mar 2026 23:00 UTC = 29 Mar 00:00 Paris (winter); the clocks go forward at 02:00 → 04:00 is 02:00 UTC.
    expect(nextDailyResetAt(Date.UTC(2026, 2, 28, 23))).toBe(Date.UTC(2026, 2, 29, 2))
  })

  it('formats the server time and the countdown', () => {
    expect(formatParisTime(Date.UTC(2026, 10, 28, 11, 4))).toBe('12:04')
    expect(formatResetCountdown((15 * 60 + 56) * 60_000)).toBe('15 h 56')
    expect(formatResetCountdown(42 * 60_000 - 1)).toBe('42 min')
  })
})
