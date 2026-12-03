import { describe, expect, it } from 'vitest'

import { formatCompact, formatExactHourly, formatHourlyEarnings, formatInteger } from '#helpers/number'

const NNBSP = '\u202f'

describe('formatInteger (slice 067 §3.3)', () => {
  it('writes French groups with a narrow non-breaking space', () => {
    expect(formatInteger(12480)).toBe(`12${NNBSP}480`)
    expect(formatInteger(1_250_000)).toBe(`1${NNBSP}250${NNBSP}000`)
    expect(formatInteger(0)).toBe('0')
    expect(formatInteger(950)).toBe('950')
  })

  it('floors', () => {
    expect(formatInteger(12.9)).toBe('12')
    expect(formatInteger(999.99)).toBe('999')
  })
})

describe('formatCompact (slice 067 §3.3)', () => {
  it('keeps the integer below a thousand', () => {
    expect(formatCompact(0)).toBe('0')
    expect(formatCompact(950)).toBe('950')
    expect(formatCompact(999.7)).toBe('999')
  })

  it('uses a French decimal comma and a narrow space before the unit', () => {
    expect(formatCompact(12_480)).toBe(`12,4${NNBSP}k`)
    expect(formatCompact(1_250_000)).toBe(`1,2${NNBSP}M`)
    expect(formatCompact(3_400_000_000)).toBe(`3,4${NNBSP}Md`)
  })

  it('drops a zero decimal and the decimal from 100 units on', () => {
    expect(formatCompact(5000)).toBe(`5${NNBSP}k`)
    expect(formatCompact(150_900)).toBe(`150${NNBSP}k`)
    expect(formatCompact(999_999)).toBe(`999${NNBSP}k`)
  })

  it('floors so a stock is never overstated', () => {
    expect(formatCompact(12_999)).toBe(`12,9${NNBSP}k`)
    expect(formatCompact(5_700)).toBe(`5,7${NNBSP}k`)
    expect(formatCompact(1_999_999)).toBe(`1,9${NNBSP}M`)
  })

  it('writes a loss with a minus sign', () => {
    expect(formatCompact(-1_500)).toBe(`−1,5${NNBSP}k`)
  })
})

describe('hourly production', () => {
  it('writes the compact rate and its exact value', () => {
    expect(formatHourlyEarnings(1)).toBe(`~3,6${NNBSP}k/h`)
    expect(formatHourlyEarnings(0.05)).toBe('~180/h')
    expect(formatExactHourly(3.4667)).toBe(`12${NNBSP}480/h`)
  })
})
