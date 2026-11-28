import { objectivePeriod } from '#core/objective/period'

const utc = (iso: string) => new Date(iso).getTime()

describe('objectivePeriod (slice 052, Europe/Paris, 04:00)', () => {
  it('starts the day at 04:00 local time: 03:59 still belongs to the previous day', () => {
    // Winter (UTC+1): 04:00 Paris = 03:00 UTC.
    expect(objectivePeriod({
      at: utc('2026-11-27T02:59:00Z'),
      kind: 'daily',
    })).toEqual({
      key: 'd:2026-11-26',
      start: utc('2026-11-26T03:00:00Z'),
      end: utc('2026-11-27T03:00:00Z'),
    })
    expect(objectivePeriod({
      at: utc('2026-11-27T03:00:00Z'),
      kind: 'daily',
    }).key).toBe('d:2026-11-27')
  })

  it('follows summer time (UTC+2)', () => {
    expect(objectivePeriod({
      at: utc('2026-07-14T02:30:00Z'),
      kind: 'daily',
    })).toEqual({
      key: 'd:2026-07-14',
      start: utc('2026-07-14T02:00:00Z'),
      end: utc('2026-07-15T02:00:00Z'),
    })
  })

  it('handles the DST changes: the spring day lasts 23 h and the autumn day 25 h', () => {
    // Clocks go forward on Sunday 29 March 2026: the day started on Saturday at 04:00 lasts 23 h.
    const spring = objectivePeriod({
      at: utc('2026-03-28T12:00:00Z'),
      kind: 'daily',
    })
    expect(spring.key).toBe('d:2026-03-28')
    expect(spring.start).toBe(utc('2026-03-28T03:00:00Z'))
    expect(spring.end).toBe(utc('2026-03-29T02:00:00Z'))

    // Clocks go back on Sunday 25 October 2026: the day started on Saturday at 04:00 lasts 25 h.
    const autumn = objectivePeriod({
      at: utc('2026-10-24T12:00:00Z'),
      kind: 'daily',
    })
    expect(autumn.start).toBe(utc('2026-10-24T02:00:00Z'))
    expect(autumn.end).toBe(utc('2026-10-25T03:00:00Z'))
  })

  it('starts the week on Monday 04:00 with the ISO week of that Monday', () => {
    // Monday 23 Nov 2026, 03:59 Paris: still the week of Monday 16.
    expect(objectivePeriod({
      at: utc('2026-11-23T02:59:00Z'),
      kind: 'weekly',
    }).key).toBe('w:2026-W47')
    expect(objectivePeriod({
      at: utc('2026-11-23T03:00:00Z'),
      kind: 'weekly',
    })).toEqual({
      key: 'w:2026-W48',
      start: utc('2026-11-23T03:00:00Z'),
      end: utc('2026-11-30T03:00:00Z'),
    })
    // Sunday evening is still week 48.
    expect(objectivePeriod({
      at: utc('2026-11-29T21:00:00Z'),
      kind: 'weekly',
    }).key).toBe('w:2026-W48')
  })

  it('uses the ISO week-numbering year around new year', () => {
    // Monday 28 Dec 2026 is in ISO week 53 of 2026; Monday 4 Jan 2027 is week 1 of 2027.
    expect(objectivePeriod({
      at: utc('2026-12-31T12:00:00Z'),
      kind: 'weekly',
    }).key).toBe('w:2026-W53')
    expect(objectivePeriod({
      at: utc('2027-01-05T12:00:00Z'),
      kind: 'weekly',
    }).key).toBe('w:2027-W01')
  })
})
