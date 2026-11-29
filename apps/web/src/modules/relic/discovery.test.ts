import { describe, expect, it } from 'vitest'
import { BuildingCode } from '@eoneom/api-client'

import { isBuildingKnown } from '#relic/discovery'

describe('Reliquaire discovery (slice 050)', () => {
  it('leaves the Reliquaire out of building pickers before a relic clue', () => {
    expect(isBuildingKnown(BuildingCode.RELIQUARY, false)).toBe(false)
    expect(isBuildingKnown(BuildingCode.RELIQUARY, true)).toBe(true)
    expect(isBuildingKnown(BuildingCode.RESEARCH_LAB, false)).toBe(true)
  })
})
