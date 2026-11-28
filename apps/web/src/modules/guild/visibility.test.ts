import { describe, expect, it } from 'vitest'

import { isGuildExclusiveListed } from '#guild/visibility'

describe('guild exclusives in catalogues (slice 056)', () => {
  it('lists regular entries and the exclusives of the player\'s guild', () => {
    expect(isGuildExclusiveListed({})).toBe(true)
    expect(isGuildExclusiveListed({ guild: { dormant: false } })).toBe(true)
  })

  it('hides dormant exclusives unless the player still owns some', () => {
    expect(isGuildExclusiveListed({ guild: { dormant: true } })).toBe(false)
    expect(isGuildExclusiveListed({ guild: { dormant: true } }, 0)).toBe(false)
    expect(isGuildExclusiveListed({ guild: { dormant: true } }, 12)).toBe(true)
  })
})
