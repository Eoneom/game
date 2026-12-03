import { describe, expect, it } from 'vitest'

import { formatCompactAmount, formatDate, transformDecimals } from './transform'

describe('formatDate', () => {
  it('returns DD/MM/YYYY HH:mm with zero-padded parts', () => {
    const ts = new Date(2024, 2, 5, 4, 2, 0).getTime()
    expect(formatDate(ts)).toBe('05/03/2024 04:02')
  })

  it('formats start of year midnight', () => {
    const ts = new Date(2024, 0, 1, 0, 0, 0).getTime()
    expect(formatDate(ts)).toBe('01/01/2024 00:00')
  })

  it('formats end of day', () => {
    const ts = new Date(2023, 11, 31, 23, 59, 0).getTime()
    expect(formatDate(ts)).toBe('31/12/2023 23:59')
  })
})

describe('transformDecimals', () => {
  it('returns « 0 » for zero (slice 041)', () => {
    expect(transformDecimals(0)).toBe('0')
  })

  it('returns an empty string for a missing value', () => {
    expect(transformDecimals(undefined)).toBe('')
  })

  it('compacts thousands and millions', () => {
    expect(transformDecimals(950)).toBe('950')
    expect(transformDecimals(12480)).toBe('12.48k')
    expect(transformDecimals(3_400_000)).toBe('3.4M')
  })
})

describe('formatCompactAmount', () => {
  it('keeps at most one decimal below 100 units and none above', () => {
    expect(formatCompactAmount(800)).toBe('800')
    expect(formatCompactAmount(5000)).toBe('5k')
    expect(formatCompactAmount(12_580)).toBe('12.5k')
    expect(formatCompactAmount(150_900)).toBe('150k')
    expect(formatCompactAmount(1_250_000)).toBe('1.2M')
  })
})
