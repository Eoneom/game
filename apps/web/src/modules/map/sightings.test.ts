import { describe, expect, it } from 'vitest'

import { liveStretches, stretchPosition } from '#map/sightings'

const stretch = { points: [ [ 5, 5 ], [ 6, 5 ], [ 7, 6 ] ] as [number, number][], enter_at: 1_000, exit_at: 3_000 }

describe('sighted movements (slice 064)', () => {
  it('moves the token along the stretch between its entry and exit, and nowhere else', () => {
    expect(stretchPosition(stretch, 999)).toBeNull()
    expect(stretchPosition(stretch, 1_000)).toEqual({ x: 5, y: 5 })
    expect(stretchPosition(stretch, 1_500)).toEqual({ x: 5.5, y: 5 })
    expect(stretchPosition(stretch, 2_500)).toEqual({ x: 6.5, y: 5.5 })
    expect(stretchPosition(stretch, 3_000)).toEqual({ x: 7, y: 6 })
    expect(stretchPosition(stretch, 3_001)).toBeNull()
  })

  it('keeps current and coming stretches only', () => {
    expect(liveStretches([ stretch, { ...stretch, exit_at: 500 } ], 900)).toEqual([ stretch ])
  })
})
