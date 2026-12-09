import { describe, expect, it } from 'vitest'

import { parseSeedSearch, seedLink } from '#world-event/seed-search'

describe('seeding dialog search (slice 076)', () => {
  it('keeps a target only with its kind, its id and an event', () => {
    expect(parseSeedSearch({ seed: 'e', target_kind: 'city', target_id: 'c1' })).toEqual({ seed: 'e', target_kind: 'city', target_id: 'c1' })
    expect(parseSeedSearch({ seed: 'e', target_kind: 'castle', target_id: 'c1' })).toEqual({ seed: 'e', target_kind: undefined, target_id: undefined })
    expect(parseSeedSearch({ target_kind: 'city', target_id: 'c1' })).toEqual({ seed: undefined, target_kind: undefined, target_id: undefined })
    expect(parseSeedSearch({ seed: '' })).toEqual({ seed: undefined, target_kind: undefined, target_id: undefined })
  })

  it('links to the dialog, prefilled or not', () => {
    expect(seedLink('e')).toEqual({ to: '/events', search: { seed: 'e' } })
    expect(seedLink('e', { kind: 'outpost', id: 'o1' })).toEqual({ to: '/events', search: { seed: 'e', target_kind: 'outpost', target_id: 'o1' } })
  })
})
