import type { Coordinates } from '#core/world/value/coordinates'
import type { VisionSource } from '#core/world/fog/constant'
import {
  cellIndexOf,
  isInWorld,
  MapKnowledge,
} from '#core/world/fog/knowledge'

/** The cells of a Manhattan disc inside the world, centre first then ring by ring. */
export const discCells = (center: Coordinates, radius: number): Coordinates[] => {
  const cells: Coordinates[] = []
  if (isInWorld(center)) {
    cells.push({
      x: center.x,
      y: center.y,
    })
  }
  for (let distance = 1; distance <= radius; distance++) {
    for (let dx = -distance; dx <= distance; dx++) {
      const rest = distance - Math.abs(dx)
      const candidates = rest === 0
        ? [
          {
            x: center.x + dx,
            y: center.y,
          },
        ]
        : [
          {
            x: center.x + dx,
            y: center.y - rest,
          },
          {
            x: center.x + dx,
            y: center.y + rest,
          },
        ]
      for (const cell of candidates) {
        if (isInWorld(cell)) {
          cells.push(cell)
        }
      }
    }
  }
  return cells
}

const discIndices = (center: Coordinates, radius: number): number[] => discCells(center, radius).map(cellIndexOf)

/**
 * En vue (slice 064 §2): computed on read from the vision sources, never stored. A few dozen sources make a few
 * hundred cells, so a bitmap built per request is enough.
 */
export class VisionService {
  static cells(sources: VisionSource[]): MapKnowledge {
    return MapKnowledge.fromIndices(sources.flatMap(source => discIndices(source, source.radius)))
  }
}
