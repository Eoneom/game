import { WorldEventService } from '#app/service/world-event'
import type { WorldEventRecord } from '#core/world-event/type'

const AT = Date.UTC(2026, 11, 3, 12, 0)
const HOUR = 3_600_000

/** A static environmental event over a radius-4 disc around (x, y). */
const event = (code: string, x: number, y: number): WorldEventRecord => ({
  id: `${code}-${x}-${y}`,
  code,
  kind: 'environment',
  status: 'active',
  announce_at: AT - 2 * HOUR,
  starts_at: AT - HOUR,
  ends_at: AT + 10 * HOUR,
  finished_at: null,
  region: {
    center: {
      x,
      y,
    },
    radius: 4,
  },
  params: {},
  state: {},
  created_at: 0,
}) as unknown as WorldEventRecord

describe('favourable weather in the modifier cache (slice 076)', () => {
  const service = new WorldEventService({} as never)
  service.loadModifiers([
    event('radioactive_storm', 20, 20),
    event('fertile_rain', 22, 20),
    event('clear_sky', 60, 60),
    event('tailwind', 100, 100),
    event('mist', 140, 140),
    event('tailwind', 142, 140),
  ], 1)

  const here = (x: number, y: number) => ({
    x,
    y,
  })
  const far = here(300, 300)

  it('production: storm and rain stack on the same cell, the clear sky brings its solar factor, nothing elsewhere', () => {
    expect(service.getProductionModifiers(here(21, 20), AT)).toEqual({
      storm: true,
      resource: {
        plastic: 1,
        mushroom: 1.4,
        plasma: 1,
        water: 1.2,
      },
      solar: 1,
      codes: [
        'radioactive_storm',
        'fertile_rain',
      ],
    })
    expect(service.getProductionModifiers(here(60, 60), AT)).toMatchObject({
      storm: false,
      resource: { plasma: 1.4 },
      solar: 1.5,
      codes: [ 'clear_sky' ],
    })
    expect(service.getProductionModifiers(here(100, 100), AT).resource.plastic).toBe(1.25)
    expect(service.getProductionModifiers(far, AT)).toEqual({
      storm: false,
      resource: {
        plastic: 1,
        mushroom: 1,
        plasma: 1,
        water: 1,
      },
      solar: 1,
      codes: [],
    })
    // Before the start or after the end.
    expect(service.getProductionModifiers(here(60, 60), AT - 2 * HOUR).codes).toEqual([])
    expect(service.getProductionModifiers(here(60, 60), AT + 11 * HOUR).codes).toEqual([])
  })

  it('movement: × 0.8 with the wind at either end, multiplied with the storm or the mist', () => {
    expect(service.getMovementWorldEvent(here(100, 100), far, AT)).toEqual([
      {
        code: 'tailwind',
        multiplier: 0.8,
      },
    ])
    expect(service.getMovementDurationMultiplier(far, here(100, 101), AT)).toBe(0.8)
    expect(service.getMovementWorldEvent(here(141, 140), far, AT)).toEqual([
      {
        code: 'mist',
        multiplier: 1.1,
      },
      {
        code: 'tailwind',
        multiplier: 0.8,
      },
    ])
    expect(service.getMovementDurationMultiplier(here(141, 140), far, AT)).toBeCloseTo(0.88, 10)
    // Wind at one end, storm at the other.
    expect(service.getMovementDurationMultiplier(here(100, 100), here(20, 20), AT)).toBe(1.25 * 0.8)
    // The rain and the clear sky do not change durations.
    expect(service.getMovementDurationMultiplier(here(22, 22), here(60, 60), AT)).toBe(1.25)
    expect(service.getMovementDurationMultiplier(here(60, 60), far, AT)).toBe(1)
  })
})
