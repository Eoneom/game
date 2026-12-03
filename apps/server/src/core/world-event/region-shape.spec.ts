import { describe, expect, it } from 'vitest'

import {
  REGION_EXTENT_FACTOR,
  regionBoundary,
  regionOutline,
  regionShapeContains,
} from '#core/world-event/region-shape'

const region = {
  center: {
    x: 100,
    y: 100,
  },
  radius: 16,
}

/** Ray casting: is the point inside the closed polygon? */
const insidePolygon = (polygon: { x: number, y: number }[], point: { x: number, y: number }): boolean => {
  let inside = false
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const a = polygon[index]
    const b = polygon[previous]
    if ((a.y > point.y) !== (b.y > point.y) && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside
    }
  }
  return inside
}

const cellsOf = (shape: { center: { x: number, y: number }, radius: number }) => {
  const reach = Math.ceil(shape.radius * REGION_EXTENT_FACTOR) + 1
  const cells: { x: number, y: number }[] = []
  for (let dy = -reach; dy <= reach; dy += 1) {
    for (let dx = -reach; dx <= reach; dx += 1) {
      const cell = {
        x: shape.center.x + dx,
        y: shape.center.y + dy,
      }
      if (regionShapeContains(shape, cell)) {
        cells.push(cell)
      }
    }
  }
  return cells
}

describe('organic region outline (slice 053 environmental regions)', () => {
  it('always holds the centre and a core of 70 % of the radius, never beyond its reach', () => {
    expect(regionShapeContains(region, region.center)).toBe(true)
    for (let step = 0; step < 32; step += 1) {
      const angle = (2 * Math.PI * step) / 32
      const boundary = regionBoundary(region, angle)
      expect(boundary).toBeGreaterThanOrEqual(region.radius * 0.7)
      expect(boundary).toBeLessThanOrEqual(region.radius * REGION_EXTENT_FACTOR)
    }
    expect(regionShapeContains(region, {
      x: 100 + Math.ceil(16 * REGION_EXTENT_FACTOR) + 1,
      y: 100,
    })).toBe(false)
  })

  it('covers about the area of the old square without being one', () => {
    const cells = cellsOf(region)
    const square = (2 * region.radius + 1) ** 2
    expect(cells.length).toBeGreaterThan(square * 0.75)
    expect(cells.length).toBeLessThan(square * 1.25)
    const chebyshev = (cell: { x: number, y: number }) => Math.max(Math.abs(cell.x - 100), Math.abs(cell.y - 100))
    // Some square corners are left out, and some lobes reach past the square's sides.
    expect(cells.some(cell => chebyshev(cell) > region.radius)).toBe(true)
    expect(regionShapeContains(region, {
      x: 116,
      y: 116,
    }) && regionShapeContains(region, {
      x: 84,
      y: 84,
    }) && regionShapeContains(region, {
      x: 116,
      y: 84,
    }) && regionShapeContains(region, {
      x: 84,
      y: 116,
    })).toBe(false)
  })

  it('is deterministic per centre and radius, and differs between regions', () => {
    expect(cellsOf(region)).toEqual(cellsOf({
      center: {
        x: 100,
        y: 100,
      },
      radius: 16,
    }))
    const other = cellsOf({
      center: {
        x: 101,
        y: 100,
      },
      radius: 16,
    }).map(cell => `${cell.x - 1}:${cell.y}`)
    const own = new Set(cellsOf(region).map(cell => `${cell.x}:${cell.y}`))
    expect(other.some(key => !own.has(key))).toBe(true)
  })

  it('draws an outline whose interior matches the membership test cell by cell', () => {
    const outline = regionOutline(region, 360)
    const reach = Math.ceil(region.radius * REGION_EXTENT_FACTOR) + 1
    let agree = 0
    let total = 0
    for (let dy = -reach; dy <= reach; dy += 1) {
      for (let dx = -reach; dx <= reach; dx += 1) {
        const cell = {
          x: 100 + dx,
          y: 100 + dy,
        }
        total += 1
        if (insidePolygon(outline, cell) === regionShapeContains(region, cell)) {
          agree += 1
        }
      }
    }
    // Only cells whose centre sits on the outline itself may differ (polygon chords versus the exact curve).
    expect(agree / total).toBeGreaterThan(0.995)
  })
})
