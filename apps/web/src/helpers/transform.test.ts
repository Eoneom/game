import { describe, expect, it } from 'vitest'

import { formatSpeed } from './transform'

describe('formatSpeed', () => {
  it('keeps at most three decimals', () => {
    expect(formatSpeed(1.05)).toBe('1.05')
    expect(formatSpeed(0.78849)).toBe('0.788')
  })
})
