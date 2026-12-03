import { describe, expect, it } from 'vitest'

import { WORLD_SIZE } from '#core/world/constant/size'
import { driftCenter } from '#core/world-event/drift'
import {
  planTrack,
  regionsOverlap,
  type TrackedRegion,
  tracksOverlap,
} from '#core/world-event/region'

const HOUR = 3_600_000
const START = Date.UTC(2026, 11, 3, 12, 0)
const WINDOW = {
  announce_at: START - 2 * HOUR,
  starts_at: START,
  ends_at: START + 12 * HOUR,
}

const plan = (overrides: Partial<Parameters<typeof planTrack>[0]> = {}) => planTrack({
  heart: {
    x: 200,
    y: 200,
  },
  radius: 16,
  base_speed: 5,
  window: WINDOW,
  hour_ms: HOUR,
  scale: 1,
  settlements: [],
  taken: [],
  seed: 'storm-1',
  ...overrides,
})

const tracked = (x: number, y: number, heading: number, cells_per_hour = 5): TrackedRegion => ({
  region: {
    center: {
      x,
      y,
    },
    radius: 16,
    drift: cells_per_hour > 0 ? {
      heading,
      cells_per_hour,
    } : null,
  },
  ...WINDOW,
})

const inWorld = (point: { x: number, y: number }) => point.x >= 1 && point.y >= 1 && point.x <= WORLD_SIZE && point.y <= WORLD_SIZE

describe('drifting regions (slice 071) — track planning', () => {
  it('centres the track on the heart with a seeded speed of 5 ± 25 %, deterministic for a seed', () => {
    const track = plan()
    expect(track).not.toBeNull()
    expect(track?.drift.speed).toBeGreaterThanOrEqual(3.75)
    expect(track?.drift.speed).toBeLessThanOrEqual(6.25)
    const region = {
      center: track!.center,
      radius: 16,
      drift: {
        heading: track!.drift.heading,
        cells_per_hour: track!.drift.speed,
      },
    }
    const middle = driftCenter(region, START, START + 6 * HOUR, { sway: false })
    expect(Math.abs(middle.x - 200)).toBeLessThanOrEqual(1)
    expect(Math.abs(middle.y - 200)).toBeLessThanOrEqual(1)
    expect(plan()).toEqual(track)
  })

  it('picks the heading that sweeps the most settlements', () => {
    // A row of settlements east and west of the heart: the track runs along it.
    const settlements = Array.from({ length: 9 }, (_, index) => ({
      x: 150 + index * 12,
      y: 200,
    }))
    const track = plan({ settlements })
    const axis = (track?.drift.heading ?? 0) % 180
    expect(Math.abs(axis - 90)).toBeLessThanOrEqual(22.5)
  })

  it('keeps the track inside the world, shortening it when no full track fits', () => {
    const near_edge = plan({
      heart: {
        x: 20,
        y: 200,
      },
      speed: 5,
    })
    expect(near_edge).not.toBeNull()
    const region = {
      center: near_edge!.center,
      radius: 16,
      drift: {
        heading: near_edge!.drift.heading,
        cells_per_hour: near_edge!.drift.speed,
      },
    }
    expect(inWorld(region.center)).toBe(true)
    expect(inWorld(driftCenter(region, START, WINDOW.ends_at, { sway: false }))).toBe(true)
    // 30 cells from the corner the full 60-cell track never fits, half of it does.
    expect(plan({
      heart: {
        x: 20,
        y: 20,
      },
      speed: 5,
    })?.drift.speed).toBe(2.5)
    // 10 cells from the corner only a quarter of it fits.
    expect(plan({
      heart: {
        x: 10,
        y: 10,
      },
      speed: 5,
    })?.drift.speed).toBe(1.25)
    // Not even that: nothing fits, unless the fit is waived (admin fallback).
    expect(plan({
      heart: {
        x: 2,
        y: 2,
      },
      speed: 5,
    })).toBeNull()
    expect(plan({
      heart: {
        x: 2,
        y: 2,
      },
      speed: 5,
      fit: false,
    })?.drift.speed).toBe(5)
  })

  it('imposes the admin heading and speed', () => {
    const track = plan({
      heading: 405,
      speed: 8,
    })
    expect(track?.drift).toEqual({
      heading: 45,
      speed: 8,
    })
  })

  it('refuses crossing tracks and lets parallel distant ones pass', () => {
    const east = tracked(100, 100, 90)
    // Northbound, through (130, 100) at mid-event like the eastbound one.
    expect(tracksOverlap(east, tracked(130, 70, 0))).toBe(true)
    expect(tracksOverlap(east, tracked(100, 200, 90))).toBe(false)
    // Shown windows apart: no overlap.
    expect(tracksOverlap(east, {
      ...tracked(130, 70, 0),
      announce_at: WINDOW.ends_at + HOUR,
      starts_at: WINDOW.ends_at + 2 * HOUR,
      ends_at: WINDOW.ends_at + 8 * HOUR,
    })).toBe(false)
    // Static regions reduce to the 053 test.
    const a = tracked(100, 100, 0, 0)
    const b = tracked(140, 100, 0, 0)
    expect(tracksOverlap(a, b)).toBe(regionsOverlap(a.region, b.region))
    // The planner keeps only the headings clear of a taken track (here: one leaving eastwards from 60 cells away).
    const taken = [ tracked(260, 200, 90) ]
    const track = plan({ taken })
    expect(track).not.toBeNull()
    expect(plan({
      taken,
      heading: 281,
    })).toBeNull()
    {
      expect(tracksOverlap({
        region: {
          center: track.center,
          radius: 16,
          drift: {
            heading: track.drift.heading,
            cells_per_hour: track.drift.speed,
          },
        },
        ...WINDOW,
      }, taken[0])).toBe(false)
    }
  })
})
