import { describe, expect, it } from 'vitest'

import { formatDate } from '#admin/format'

describe('formatDate (operator console)', () => {
  it('returns DD/MM/YYYY HH:mm with zero-padded parts', () => {
    expect(formatDate(new Date(2024, 2, 5, 4, 2, 0).getTime())).toBe('05/03/2024 04:02')
  })

  it('formats start of year midnight and end of day', () => {
    expect(formatDate(new Date(2024, 0, 1, 0, 0, 0).getTime())).toBe('01/01/2024 00:00')
    expect(formatDate(new Date(2023, 11, 31, 23, 59, 0).getTime())).toBe('31/12/2023 23:59')
  })
})
