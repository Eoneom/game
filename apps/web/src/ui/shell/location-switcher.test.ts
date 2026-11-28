import { describe, expect, it } from 'vitest'

import { switchLocationPath } from '#ui/shell/location-switcher'

describe('HUD location switch (slice 057)', () => {
  it('keeps the screen from city to city', () => {
    expect(switchLocationPath('/city/a/base/building', { kind: 'city', id: 'b' })).toBe('/city/b/base/building')
    expect(switchLocationPath('/city/a/base/', { kind: 'city', id: 'b' })).toBe('/city/b')
    expect(switchLocationPath('/city/a/world/movement/send', { kind: 'city', id: 'b' })).toBe('/city/b/world/movement')
    expect(switchLocationPath('/city/a/world/map', { kind: 'city', id: 'b' })).toBe('/city/b/world/map')
  })

  it('maps the screens an outpost has, else its dashboard', () => {
    expect(switchLocationPath('/city/a/base/troop', { kind: 'outpost', id: 'o' })).toBe('/outpost/o/troop')
    expect(switchLocationPath('/city/a/base/building', { kind: 'outpost', id: 'o' })).toBe('/outpost/o')
    expect(switchLocationPath('/outpost/o/troop', { kind: 'city', id: 'b' })).toBe('/city/b/base/troop')
    expect(switchLocationPath('/outpost/o', { kind: 'city', id: 'b' })).toBe('/city/b')
  })

  it('leaves empire screens where they are', () => {
    expect(switchLocationPath('/exchange', { kind: 'city', id: 'b' })).toBeNull()
    expect(switchLocationPath('/inbox/report', { kind: 'outpost', id: 'o' })).toBeNull()
  })
})
