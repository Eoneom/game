import { describe, expect, it } from 'vitest'

import { applyOrder, isMoveAllowed, moveId, rechainSchedule } from '#ui/queue-reorder'

const rows = [
  { id: 'a', code: 'farm' },
  { id: 'b', code: 'mine' },
  { id: 'c', code: 'farm' },
  { id: 'd', code: 'lab' },
]
const byCode = (row: { code: string }) => row.code

describe('queue reordering helpers', () => {
  it('moves one id to a new index', () => {
    expect(moveId([ 'a', 'b', 'c', 'd' ], 0, 2)).toEqual([ 'b', 'c', 'a', 'd' ])
    expect(moveId([ 'a', 'b', 'c', 'd' ], 3, 1)).toEqual([ 'a', 'd', 'b', 'c' ])
  })

  it('refuses a move that passes a row of the same group, or goes nowhere', () => {
    expect(isMoveAllowed(rows, 0, 1, byCode)).toBe(true)
    expect(isMoveAllowed(rows, 0, 2, byCode)).toBe(false)
    expect(isMoveAllowed(rows, 2, 0, byCode)).toBe(false)
    expect(isMoveAllowed(rows, 2, 1, byCode)).toBe(true)
    expect(isMoveAllowed(rows, 3, 0, byCode)).toBe(true)
    expect(isMoveAllowed(rows, 1, 1, byCode)).toBe(false)
    expect(isMoveAllowed(rows, 0, 4, byCode)).toBe(false)
    expect(isMoveAllowed(rows, 0, 2)).toBe(true)
  })

  it('applies an order, and keeps the rows when the ids are stale', () => {
    expect(applyOrder(rows, [ 'd', 'a', 'b', 'c' ]).map(row => row.id)).toEqual([ 'd', 'a', 'b', 'c' ])
    expect(applyOrder(rows, [ 'd', 'a', 'b' ])).toBe(rows)
    expect(applyOrder(rows, [ 'd', 'a', 'b', 'x' ])).toBe(rows)
    expect(applyOrder(rows, [ 'a', 'a', 'b', 'c' ])).toBe(rows)
  })

  it('chains the schedule again from the first start', () => {
    const scheduled = [
      { id: 'b', duration_seconds: 20, start_at: 11_000, finish_at: 31_000 },
      { id: 'a', duration_seconds: 10, start_at: 1_000, finish_at: 11_000 },
    ]
    expect(rechainSchedule(scheduled)).toEqual([
      { id: 'b', duration_seconds: 20, start_at: 1_000, finish_at: 21_000 },
      { id: 'a', duration_seconds: 10, start_at: 21_000, finish_at: 31_000 },
    ])
    expect(rechainSchedule([])).toEqual([])
  })
})
