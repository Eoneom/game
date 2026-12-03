import { describe, expect, it } from 'vitest'

import { compareCoordinates, formatCoordinates } from '#helpers/coordinates'

describe('formatCoordinates (slice 067)', () => {
  it('writes « (x, y) » with the parentheses', () => {
    expect(formatCoordinates({ x: 12, y: 34 })).toBe('(12, 34)')
  })

  it('sorts numerically by x, then y', () => {
    const sorted = [ { x: 10, y: 2 }, { x: 9, y: 50 }, { x: 10, y: 1 } ].sort(compareCoordinates)
    expect(sorted).toEqual([ { x: 9, y: 50 }, { x: 10, y: 1 }, { x: 10, y: 2 } ])
  })
})
