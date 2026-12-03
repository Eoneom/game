import { describe, expect, it } from 'vitest'

import {
  coverWindow,
  driftCenter,
  type DriftingRegion,
  realDrift,
  regionAt,
  swayAmplitude,
  sweptCells,
  towardCompass,
  trackOf,
} from '#core/world-event/drift'
import {
  regionBoundary,
  regionOutline,
  regionShapeContains,
} from '#core/world-event/region-shape'

const HOUR = 3_600_000
const START = Date.UTC(2026, 11, 3, 12, 0)
const END = START + 12 * HOUR

const storm = (heading: number, cells_per_hour = 5): DriftingRegion => ({
  center: {
    x: 100,
    y: 100,
  },
  radius: 16,
  drift: {
    heading,
    cells_per_hour,
  },
})

/** The centre without its sway: `S + u × d`. */
const straight = (region: DriftingRegion, at: number) => driftCenter(region, START, at, { sway: false })

describe('drifting regions (slice 071) — core', () => {
  it('slides the centre along the track: at the start, mid-way and at the end', () => {
    const region = storm(90)
    expect(driftCenter(region, START, START - HOUR)).toEqual(region.center)
    expect(driftCenter(region, START, START)).toEqual(region.center)
    expect(straight(region, START + 6 * HOUR).x).toBeCloseTo(130)
    expect(straight(region, START + 6 * HOUR).y).toBeCloseTo(100)
    expect(straight(region, END).x).toBeCloseTo(160)
    expect(trackOf(region, START, END, 4)).toHaveLength(5)
    expect(trackOf(region, START, END, 4)[0]).toEqual(region.center)
    // From now to the end only (the map's remaining track).
    expect(trackOf(region, START, END, 4, START + 6 * HOUR)[0].x).toBeCloseTo(driftCenter(region, START, START + 6 * HOUR).x)
  })

  it('stays static without a drift or at speed 0', () => {
    for (const region of [
      {
        center: {
          x: 50,
          y: 60,
        },
        radius: 14,
      },
      {
        center: {
          x: 50,
          y: 60,
        },
        radius: 14,
        drift: null,
      },
      {
        ...storm(45, 0),
      },
    ]) {
      expect(driftCenter(region, START, END)).toEqual(region.center)
      expect(regionAt(region, START, END)).toEqual({
        center: region.center,
        radius: region.radius,
      })
      expect(swayAmplitude(region)).toBe(0)
    }
  })

  it('reads the heading as a compass bearing: 0° north (y grows), 90° east (x grows)', () => {
    const north = straight(storm(0), START + 2 * HOUR)
    expect(north.x).toBeCloseTo(100)
    expect(north.y).toBeCloseTo(110)
    const east = straight(storm(90), START + 2 * HOUR)
    expect(east.x).toBeCloseTo(110)
    expect(east.y).toBeCloseTo(100)
    expect(towardCompass(0)).toBe('vers le nord')
    expect(towardCompass(44)).toBe('vers le nord-est')
    expect(towardCompass(90)).toBe('vers l\'est')
    expect(towardCompass(200)).toBe('vers le sud')
    expect(towardCompass(-45)).toBe('vers le nord-ouest')
    expect(towardCompass(359)).toBe('vers le nord')
  })

  it('sways sideways from zero at the start, never farther than a quarter radius', () => {
    const region = storm(30)
    const amplitude = swayAmplitude(region)
    expect(amplitude).toBe(4)
    let widest = 0
    for (let at = START; at <= END; at += HOUR / 12) {
      const swayed = driftCenter(region, START, at)
      const line = straight(region, at)
      widest = Math.max(widest, Math.hypot(swayed.x - line.x, swayed.y - line.y))
      expect(Math.hypot(swayed.x - line.x, swayed.y - line.y)).toBeLessThanOrEqual(amplitude + 1e-9)
    }
    expect(widest).toBeGreaterThan(amplitude * 0.9)
  })

  it('keeps the outline seeded by the start centre and turns its lobes by at most half a radian per radius', () => {
    const region = storm(120)
    const later = regionAt(region, START, START + 6 * HOUR)
    expect(later.seed).toEqual({
      center: region.center,
      radius: region.radius,
    })
    expect(later.turn).toBeCloseTo(30 / 16)
    // At the start, the drifting outline is the static one of the same centre and radius (053).
    const start = regionAt(region, START, START)
    const still = {
      center: region.center,
      radius: region.radius,
    }
    expect(regionOutline(start, 24)).toEqual(regionOutline(still, 24))
    // A small travel reshapes the edge a little only: the boundary moves by at most Σ a_k × 0.5 × turn radii.
    const nudged = {
      ...start,
      turn: 0.01,
    }
    for (let step = 0; step < 24; step += 1) {
      const angle = (2 * Math.PI * step) / 24
      expect(Math.abs(regionBoundary(nudged, angle) - regionBoundary(start, angle))).toBeLessThan(region.radius * 1.2 * 0.5 * 0.01 * 0.4)
    }
    expect(regionShapeContains(later, {
      x: Math.round(later.center.x),
      y: Math.round(later.center.y),
    })).toBe(true)
  })

  it('finds the cover window of a cell within one sample of a brute-force scan', () => {
    const region = storm(70)
    const cells = [
      {
        x: 130,
        y: 108,
      },
      {
        x: 100,
        y: 100,
      },
      {
        x: 160,
        y: 125,
      },
      {
        x: 100,
        y: 160,
      },
    ]
    const sample = (0.25 / 5) * HOUR
    for (const cell of cells) {
      let first: number | null = null
      let last: number | null = null
      for (let at = START; at <= END; at += 60_000) {
        if (regionShapeContains(regionAt(region, START, at), cell)) {
          first ??= at
          last = at
        }
      }
      const window = coverWindow(region, START, END, cell)
      if (first === null || last === null) {
        expect(window).toBeNull()
        continue
      }
      expect(window).not.toBeNull()
      expect(Math.abs((window?.from ?? 0) - first)).toBeLessThanOrEqual(sample + 60_000)
      expect(Math.abs((window?.to ?? 0) - last)).toBeLessThanOrEqual(sample + 60_000)
    }
    // A static region covers its cells for the whole event.
    expect(coverWindow({
      center: {
        x: 100,
        y: 100,
      },
      radius: 16,
    }, START, END, {
      x: 101,
      y: 100,
    })).toEqual({
      from: START,
      to: END,
    })
  })

  it('returns the swept subset of the given cells, deterministic for equal inputs', () => {
    const region = storm(90)
    const cells = [
      {
        x: 100,
        y: 100,
      },
      {
        x: 150,
        y: 102,
      },
      {
        x: 150,
        y: 160,
      },
      {
        x: 40,
        y: 100,
      },
    ]
    const swept = sweptCells(region, START, END, cells)
    expect(swept).toEqual([
      cells[0],
      cells[1],
    ])
    expect(swept.every(cell => cells.includes(cell))).toBe(true)
    expect(sweptCells(region, START, END, cells)).toEqual(swept)
    expect(coverWindow(region, START, END, cells[1])).toEqual(coverWindow(storm(90), START, END, {
      x: 150,
      y: 102,
    }))
  })

  it('turns a stored game-hour speed into a real-time one', () => {
    expect(realDrift({
      heading: 45,
      speed: 5,
    }, 1)).toEqual({
      heading: 45,
      cells_per_hour: 5,
    })
    expect(realDrift({
      heading: 45,
      speed: 5,
    }, 10).cells_per_hour).toBeCloseTo(50)
  })
})
