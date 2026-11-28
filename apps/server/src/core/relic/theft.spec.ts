import {
  pickEvacuationCity,
  pickNearestCity,
  theftChance,
} from '#core/relic/theft'
import { RelicService } from '#core/relic/service'

describe('relic theft (slice 050)', () => {
  it('computes 0.55 − 0.08 × Reliquaire + 0.10 with a carrier + deltas, clamped to 10–90 %', () => {
    expect(theftChance({
      reliquary_level: 0,
      attacker_has_carrier: false,
      delta: 0,
    })).toBe(0.55)
    expect(theftChance({
      reliquary_level: 5,
      attacker_has_carrier: true,
      delta: 0,
    })).toBe(0.25)
    expect(theftChance({
      reliquary_level: 5,
      attacker_has_carrier: false,
      delta: -0.15,
    })).toBe(0.1)
    expect(theftChance({
      reliquary_level: 0,
      attacker_has_carrier: true,
      delta: 0.3,
    })).toBe(0.9)
  })

  it('evacuates to the highest Reliquaire, then the nearest, then the oldest city', () => {
    const from = {
      x: 10,
      y: 10,
    }
    const candidates = [
      {
        city_id: 'near-low',
        coordinates: {
          x: 11,
          y: 10,
        },
        reliquary_level: 1,
        order: 0,
      },
      {
        city_id: 'far-high',
        coordinates: {
          x: 30,
          y: 30,
        },
        reliquary_level: 3,
        order: 1,
      },
      {
        city_id: 'near-high',
        coordinates: {
          x: 12,
          y: 10,
        },
        reliquary_level: 3,
        order: 2,
      },
    ]
    expect(pickEvacuationCity(candidates, from)?.city_id).toBe('near-high')
    expect(pickEvacuationCity([], from)).toBeNull()
    expect(pickNearestCity(candidates, from)?.city_id).toBe('near-low')
  })

  it('shows the theft protection of each Reliquaire level', () => {
    expect([
      0,
      1,
      3,
      5,
    ].map(level => RelicService.theftProtection(level))).toEqual([
      0,
      0.08,
      0.24,
      0.4,
    ])
  })
})
