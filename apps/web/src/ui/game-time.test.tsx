import React from 'react'
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { GameTime, formatGameTime, formatGameTimeTitle } from '#ui/game-time'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** 3 December 2026, 14:32 local time. */
const NOW = new Date(2026, 11, 3, 14, 32).getTime()

describe('formatGameTime (slice 067 §3.4)', () => {
  it('reads past moments as relative, then as a date after a week', () => {
    expect(formatGameTime(NOW - 20_000, NOW)).toBe('à l’instant')
    expect(formatGameTime(NOW, NOW)).toBe('à l’instant')
    expect(formatGameTime(NOW - 5 * MINUTE, NOW)).toBe('il y a 5 min')
    expect(formatGameTime(NOW - 3 * HOUR - 10 * MINUTE, NOW)).toBe('il y a 3 h')
    expect(formatGameTime(NOW - 2 * DAY - HOUR, NOW)).toBe('il y a 2 j')
    expect(formatGameTime(new Date(2026, 10, 20, 9, 0).getTime(), NOW)).toBe('le 20 nov.')
    expect(formatGameTime(new Date(2025, 11, 3, 9, 0).getTime(), NOW)).toBe('le 3 déc. 2025')
  })

  it('reads future moments as a clock', () => {
    expect(formatGameTime(new Date(2026, 11, 3, 18, 5).getTime(), NOW)).toBe('à 18:05')
    expect(formatGameTime(new Date(2026, 11, 4, 9, 7).getTime(), NOW)).toBe('demain à 09:07')
    expect(formatGameTime(new Date(2026, 11, 5, 14, 32).getTime(), NOW)).toBe('le 5 déc. à 14:32')
    expect(formatGameTime(new Date(2027, 0, 3, 8, 0).getTime(), NOW)).toBe('le 3 janv. 2027 à 08:00')
  })

  it('counts calendar days around midnight', () => {
    const lateEvening = new Date(2026, 11, 3, 23, 50).getTime()
    expect(formatGameTime(new Date(2026, 11, 3, 23, 59).getTime(), lateEvening)).toBe('à 23:59')
    expect(formatGameTime(new Date(2026, 11, 4, 0, 10).getTime(), lateEvening)).toBe('demain à 00:10')
    const afterMidnight = new Date(2026, 11, 4, 0, 5).getTime()
    expect(formatGameTime(new Date(2026, 11, 3, 23, 50).getTime(), afterMidnight)).toBe('il y a 15 min')
    expect(formatGameTime(new Date(2026, 11, 5, 23, 59).getTime(), afterMidnight)).toBe('demain à 23:59')
  })

  it('writes the exact moment for the tooltip', () => {
    expect(formatGameTimeTitle(NOW)).toBe('3 décembre 2026 à 14:32')
  })
})

describe('GameTime', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders a <time> with dateTime and the exact moment in title', () => {
    const at = NOW - 5 * MINUTE
    render(<GameTime at={at} />)
    const time = screen.getByText('il y a 5 min')
    expect(time.tagName).toBe('TIME')
    expect(time).toHaveAttribute('dateTime', new Date(at).toISOString())
    expect(time).toHaveAttribute('title', '3 décembre 2026 à 14:27')
  })

  it('refreshes every 30 seconds from one shared ticker', () => {
    render(<><GameTime at={NOW - 50_000} /><GameTime at={NOW - 110_000} /></>)
    expect(screen.getByText('à l’instant')).toBeInTheDocument()
    expect(screen.getByText('il y a 1 min')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(30_000)
    })
    expect(screen.getByText('il y a 1 min')).toBeInTheDocument()
    expect(screen.getByText('il y a 2 min')).toBeInTheDocument()
    expect(vi.getTimerCount()).toBe(1)
  })
})
