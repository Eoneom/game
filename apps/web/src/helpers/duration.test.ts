import { describe, expect, it } from 'vitest'

import { formatDuration } from '#helpers/duration'

const MINUTE = 60
const HOUR = 3600
const DAY = 86_400

describe('formatDuration (slice 067 §3.4)', () => {
  it('compact: days and hours, hours and minutes, minutes, seconds', () => {
    expect(formatDuration(2 * DAY + 4 * HOUR + 12 * MINUTE + 9, 'compact')).toBe('2 j 04 h')
    expect(formatDuration(46 * HOUR, 'compact')).toBe('1 j 22 h')
    expect(formatDuration(2 * HOUR + 5 * MINUTE + 59, 'compact')).toBe('2 h 05')
    expect(formatDuration(14 * MINUTE + 30, 'compact')).toBe('14 min')
    expect(formatDuration(40, 'compact')).toBe('40 s')
  })

  it('precise: seconds dropped from a day on', () => {
    expect(formatDuration(2 * DAY + 4 * HOUR + 12 * MINUTE + 9, 'precise')).toBe('2 j 04 h 12 min')
    expect(formatDuration(HOUR + 2 * MINUTE + 3, 'precise')).toBe('1 h 02 min 03 s')
    expect(formatDuration(2 * MINUTE + 3, 'precise')).toBe('2 min 03 s')
    expect(formatDuration(40, 'precise')).toBe('40 s')
  })

  it('clock: days then hours:minutes', () => {
    expect(formatDuration(2 * DAY + 4 * HOUR + 12 * MINUTE + 9, 'clock')).toBe('2 j 04:12')
    expect(formatDuration(3729, 'clock')).toBe('1:02:09')
    expect(formatDuration(724, 'clock')).toBe('12:04')
    expect(formatDuration(5, 'clock')).toBe('00:05')
  })

  it('shows days from 24 h, never months', () => {
    expect(formatDuration(DAY - 1, 'compact')).toBe('23 h 59')
    expect(formatDuration(DAY, 'compact')).toBe('1 j 00 h')
    expect(formatDuration(52 * HOUR + 14 * MINUTE + 3, 'precise')).toBe('2 j 04 h 14 min')
    expect(formatDuration(45 * DAY + 3 * HOUR, 'compact')).toBe('45 j 03 h')
  })

  it('rounds up and never goes below zero', () => {
    expect(formatDuration(0.2, 'precise')).toBe('1 s')
    expect(formatDuration(-5, 'clock')).toBe('00:00')
    expect(formatDuration(0, 'compact')).toBe('0 s')
  })

  it('defaults to compact', () => {
    expect(formatDuration(HOUR)).toBe('1 h 00')
  })
})
