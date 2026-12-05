import React from 'react'
import type Konva from 'konva'
import { Group, Shape } from 'react-konva'
import { Feature, VisionSource, WORLD_SIZE } from '@eoneom/api-client'

import { GRID_COLOR } from '#map/helper'
import { WorldTerrainGrid, featureCells, featureSegments, reliefPixels } from '#map/relief'
import { MapWindow, ViewportBounds } from '#map/viewport'

/** Below this cell size the grid lines would only darken the map. */
const GRID_MIN_CELL_PX = 12
const RIVER_COLOR = '#4f8fc0'
const DRY_RIVERBED_COLOR = 'rgba(176, 146, 108, 0.7)'
const ROAD_COLOR = '#d8c497'
const MARK_COLOR = '#f2e6cc'

/** The world pre-rendered once (slice 055 §8): one pixel per cell with the hillshade, and the feature lines. */
interface ReliefImage {
  /** `null` where the browser has no 2D canvas (tests). */
  canvas: HTMLCanvasElement | null
  rivers: Float32Array
  dry_riverbeds: Float32Array
  roads: Float32Array
  bridges: Int16Array
  dams: Int16Array
}

const images = new WeakMap<WorldTerrainGrid, ReliefImage>()

/** Built once per downloaded world; the minimap reuses the same canvas. */
export const reliefImage = (grid: WorldTerrainGrid): ReliefImage => {
  const cached = images.get(grid)
  if (cached) return cached
  let canvas: HTMLCanvasElement | null = document.createElement('canvas')
  canvas.width = grid.size
  canvas.height = grid.size
  const ctx = canvas.getContext('2d')
  if (ctx && typeof ImageData !== 'undefined') {
    ctx.putImageData(new ImageData(reliefPixels(grid), grid.size, grid.size), 0, 0)
  } else {
    canvas = null
  }
  const image: ReliefImage = {
    canvas,
    rivers: featureSegments(grid, Feature.RIVER),
    dry_riverbeds: featureSegments(grid, Feature.DRY_RIVERBED),
    roads: featureSegments(grid, Feature.ROAD),
    bridges: featureCells(grid, Feature.BRIDGE),
    dams: featureCells(grid, Feature.DAM),
  }
  images.set(grid, image)
  return image
}

/** Darkness laid over Cartographié cells outside every vision source (slice 064 §12): 35 %. */
const WASH_ALPHA = Math.round(0.35 * 255)
const washes = new WeakMap<WorldTerrainGrid, { sources: readonly VisionSource[], canvas: HTMLCanvasElement | null }>()

/**
 * One pixel per cell, north row first: transparent on Inconnu cells (the parchment speaks for itself) and on the
 * Manhattan discs of the vision sources (En vue), dark elsewhere (Cartographié). Built once per grid and sources.
 */
const visionWashPixels = (grid: WorldTerrainGrid, sources: readonly VisionSource[]): Uint8ClampedArray<ArrayBuffer> => {
  const { size } = grid
  const pixels = new Uint8ClampedArray(size * size * 4)
  for (let index = 0; index < size * size; index++) {
    if (grid.terrain[index] === grid.unknown_index) continue
    const x = (index % size) + 1
    const y = Math.floor(index / size) + 1
    pixels[((size - y) * size + (x - 1)) * 4 + 3] = WASH_ALPHA
  }
  for (const source of sources) {
    for (let dy = -source.radius; dy <= source.radius; dy++) {
      const y = source.y + dy
      if (y < 1 || y > size) continue
      const span = source.radius - Math.abs(dy)
      for (let x = Math.max(1, source.x - span); x <= Math.min(size, source.x + span); x++) {
        pixels[((size - y) * size + (x - 1)) * 4 + 3] = 0
      }
    }
  }
  return pixels
}

/** The wash canvas of the main map and the minimap; `null` without a 2D canvas (tests). */
export const visionWash = (grid: WorldTerrainGrid, sources: readonly VisionSource[]): HTMLCanvasElement | null => {
  const cached = washes.get(grid)
  if (cached && cached.sources === sources) return cached.canvas
  let canvas: HTMLCanvasElement | null = document.createElement('canvas')
  canvas.width = grid.size
  canvas.height = grid.size
  const ctx = canvas.getContext('2d')
  if (ctx && typeof ImageData !== 'undefined') {
    ctx.putImageData(new ImageData(visionWashPixels(grid, sources), grid.size, grid.size), 0, 0)
  } else {
    canvas = null
  }
  washes.set(grid, { sources, canvas })
  return canvas
}

const inRange = (x: number, y: number, range: ViewportBounds) =>
  x >= range.min_x - 1 && x <= range.max_x + 1 && y >= range.min_y - 1 && y <= range.max_y + 1

interface Props {
  view: MapWindow
  grid: WorldTerrainGrid | undefined
  /** Own and allies' vision sources (slice 064): known cells outside them are washed; `undefined` = no wash. */
  vision?: readonly VisionSource[]
}

/**
 * Shaded relief of the drawn range (slice 055 §8): the pre-rendered world scaled to the zoom, then rivers, dry
 * riverbeds and roads as lines through the cell centres (width with the zoom), bridges and dams as small marks, and
 * the grid when cells are large enough.
 */
export const TerrainLayer: React.FC<Props> = ({ view, grid, vision }) => (
  <Group listening={false}>
    <Shape
      listening={false}
      perfectDrawEnabled={false}
      sceneFunc={(context: Konva.Context) => {
        const ctx = context._context
        const { range, cellSize: cell, left, top } = view
        const size = grid?.size ?? WORLD_SIZE
        ctx.fillStyle = '#1d1712'
        ctx.fillRect((0.5 - left) * cell, (top - size - 0.5) * cell, size * cell, size * cell)
        if (!grid) return
        const image = reliefImage(grid)
        const px = (x: number) => (x - left) * cell
        const py = (y: number) => (top - y) * cell
        if (image.canvas) {
          ctx.imageSmoothingEnabled = false
          const width = range.max_x - range.min_x + 1
          const height = range.max_y - range.min_y + 1
          // One line for the source rectangle, one for the destination rectangle.
          /* eslint-disable @stylistic/function-call-argument-newline */
          ctx.drawImage(
            image.canvas,
            range.min_x - 1, size - range.max_y, width, height,
            px(range.min_x - 0.5), py(range.max_y + 0.5), width * cell, height * cell
          )
          /* eslint-enable @stylistic/function-call-argument-newline */
        }

        const strokeSegments = (segments: Float32Array, color: string, width: number, dash: number[] = []) => {
          ctx.beginPath()
          for (let index = 0; index < segments.length; index += 4) {
            const x1 = segments[index]
            const y1 = segments[index + 1]
            if (!inRange(x1, y1, range)) continue
            ctx.moveTo(px(segments[index]), py(segments[index + 1]))
            ctx.lineTo(px(segments[index + 2]), py(segments[index + 3]))
          }
          ctx.strokeStyle = color
          ctx.lineWidth = width
          ctx.lineCap = 'round'
          ctx.setLineDash?.(dash)
          ctx.stroke()
          ctx.setLineDash?.([])
        }
        strokeSegments(image.dry_riverbeds, DRY_RIVERBED_COLOR, Math.max(1, cell * 0.12), [ Math.max(2, cell * 0.25), Math.max(2, cell * 0.2) ])
        strokeSegments(image.rivers, RIVER_COLOR, Math.max(1, cell * 0.2))
        strokeSegments(image.roads, ROAD_COLOR, Math.max(1, cell * 0.14))

        if (cell >= 8) {
          ctx.fillStyle = MARK_COLOR
          for (const [ cells, ratio ] of [ [ image.bridges, 0.3 ], [ image.dams, 0.5 ] ] as const) {
            for (let index = 0; index < cells.length; index += 2) {
              const x = cells[index]
              const y = cells[index + 1]
              if (!inRange(x, y, range)) continue
              ctx.fillRect(px(x) - cell * ratio / 2, py(y) - cell * 0.08, cell * ratio, cell * 0.16)
            }
          }
        }

        // Cartographié but out of sight (slice 064): the same window of the wash canvas, over the relief and its lines.
        const wash = vision ? visionWash(grid, vision) : null
        if (wash) {
          const width = range.max_x - range.min_x + 1
          const height = range.max_y - range.min_y + 1
          // One line for the source rectangle, one for the destination rectangle.
          /* eslint-disable @stylistic/function-call-argument-newline */
          ctx.drawImage(
            wash,
            range.min_x - 1, size - range.max_y, width, height,
            px(range.min_x - 0.5), py(range.max_y + 0.5), width * cell, height * cell
          )
          /* eslint-enable @stylistic/function-call-argument-newline */
        }

        if (cell < GRID_MIN_CELL_PX) return
        ctx.beginPath()
        for (let x = range.min_x; x <= range.max_x + 1; x++) {
          ctx.moveTo(px(x - 0.5), py(range.max_y + 0.5))
          ctx.lineTo(px(x - 0.5), py(range.min_y - 0.5))
        }
        for (let y = range.min_y; y <= range.max_y + 1; y++) {
          ctx.moveTo(px(range.min_x - 0.5), py(y - 0.5))
          ctx.lineTo(px(range.max_x + 0.5), py(y - 0.5))
        }
        ctx.strokeStyle = GRID_COLOR
        ctx.lineWidth = 1
        ctx.stroke()
      }}
    />
  </Group>
)
