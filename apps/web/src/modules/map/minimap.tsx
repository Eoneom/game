import React, { useEffect, useRef, useState } from 'react'
import { Coordinates, WORLD_SIZE } from '@eoneom/api-client'

import { DANGER_COLOR, PRIVATE_SITE_OUTLINE, RELATION_STYLES } from '#map/helper'
import { reliefImage } from '#map/layers/terrain'
import { WorldTerrainGrid } from '#map/relief'
import { MapPoint, MapWindow } from '#map/viewport'

/** Half a CSS pixel per cell on the 400 × 400 continent (slice 055): the canvas keeps one pixel per cell. */
const CELL_PX = 0.5
const SIZE = WORLD_SIZE * CELL_PX

interface Props {
  view: MapWindow
  /** The shaded relief of the main map, reused (slice 055). */
  grid: WorldTerrainGrid | undefined
  /** Explored cells keyed `x:y`. */
  explored: { has: (key: string) => boolean } | undefined
  own: Coordinates[]
  allied: Coordinates[]
  /** Targets of incoming attacks (red ring). */
  threatened: Coordinates[]
  /** The viewer's private sites as gold dots (slice 049); public sites are left out (density). */
  privateSites?: Coordinates[]
  /** World event regions (outlines) and points (dots), slice 053. */
  eventRegions?: { center: Coordinates; radius: number; color: string }[]
  eventPoints?: Coordinates[]
  onRecenter: (center: MapPoint) => void
}

/**
 * Minimap of the whole world (slices 044 / 055): plain 2D canvas with the main map's relief, dimmed, fog on unexplored cells, own (amber) and
 * allied (green) locations, incoming attack targets (red ring). The visible window is an HTML rectangle on top;
 * clicking or dragging recentres the main map.
 */
const NO_REGIONS: NonNullable<Props['eventRegions']> = []
const NO_POINTS: Coordinates[] = []

export const MapMinimap: React.FC<Props> = ({ view, grid, explored, own, allied, threatened, privateSites = [], eventRegions = NO_REGIONS, eventPoints = NO_POINTS, onRecenter }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [ hidden, setHidden ] = useState(false)
  const dragging = useRef(false)

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    ctx.fillStyle = '#16110d'
    ctx.fillRect(0, 0, WORLD_SIZE, WORLD_SIZE)
    const relief = grid ? reliefImage(grid).canvas : null
    if (relief) {
      ctx.drawImage(relief, 0, 0)
      ctx.fillStyle = 'rgba(10, 8, 6, 0.25)'
      ctx.fillRect(0, 0, WORLD_SIZE, WORLD_SIZE)
    }
    if (explored && typeof ImageData !== 'undefined') {
      const fog = new ImageData(WORLD_SIZE, WORLD_SIZE)
      for (let y = 1; y <= WORLD_SIZE; y++) {
        for (let x = 1; x <= WORLD_SIZE; x++) {
          if (explored.has(`${x}:${y}`)) continue
          const offset = ((WORLD_SIZE - y) * WORLD_SIZE + (x - 1)) * 4
          fog.data[offset] = 10
          fog.data[offset + 1] = 8
          fog.data[offset + 2] = 6
          fog.data[offset + 3] = 150
        }
      }
      const layer = document.createElement('canvas')
      layer.width = WORLD_SIZE
      layer.height = WORLD_SIZE
      layer.getContext('2d')?.putImageData(fog, 0, 0)
      ctx.drawImage(layer, 0, 0)
    }
    const dot = (coordinates: Coordinates, color: string) => {
      ctx.fillStyle = color
      ctx.fillRect(coordinates.x - 3, WORLD_SIZE - coordinates.y - 2, 5, 5)
    }
    allied.forEach(coordinates => dot(coordinates, RELATION_STYLES.ally.fill))
    own.forEach(coordinates => dot(coordinates, RELATION_STYLES.mine.fill))
    privateSites.forEach(coordinates => dot(coordinates, PRIVATE_SITE_OUTLINE))
    for (const region of eventRegions) {
      ctx.strokeStyle = region.color
      ctx.lineWidth = 2
      ctx.strokeRect(region.center.x - region.radius - 1, WORLD_SIZE - region.center.y - region.radius, region.radius * 2 + 1, region.radius * 2 + 1)
    }
    eventPoints.forEach(coordinates => dot(coordinates, '#7dcea0'))
    ctx.strokeStyle = DANGER_COLOR
    ctx.lineWidth = 3
    for (const coordinates of threatened) {
      ctx.beginPath()
      ctx.arc(coordinates.x - 0.5, WORLD_SIZE - coordinates.y + 0.5, 9, 0, Math.PI * 2)
      ctx.stroke()
    }
  }, [ grid, explored, own, allied, threatened, privateSites, eventRegions, eventPoints, hidden ])

  const recenterAt = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const px = Math.max(0, Math.min(SIZE, (event.clientX - rect.left) * SIZE / (rect.width || SIZE)))
    const py = Math.max(0, Math.min(SIZE, (event.clientY - rect.top) * SIZE / (rect.height || SIZE)))
    onRecenter({ x: px / CELL_PX + 0.5, y: WORLD_SIZE + 0.5 - py / CELL_PX })
  }

  if (hidden) {
    return (
      <button
        type="button"
        className="absolute bottom-2 left-2 z-10 surface-panel border-edge px-3 py-1.5 text-meta text-amber hover:text-ink"
        onClick={() => setHidden(false)}
      >
        Afficher la minicarte
      </button>
    )
  }

  // Visible window in minimap pixels (north at the top, as on the map).
  const rect = {
    left: (view.left - 0.5) * CELL_PX,
    top: (WORLD_SIZE + 0.5 - view.top) * CELL_PX,
    width: view.widthCells * CELL_PX,
    height: view.heightCells * CELL_PX,
  }

  return (
    <div className="absolute bottom-2 left-2 z-10 surface-panel border-edge p-1">
      <div
        className="relative cursor-crosshair"
        style={{ width: SIZE, height: SIZE, touchAction: 'none' }}
        aria-label="Minicarte : cliquez pour recentrer la carte"
        role="img"
        onPointerDown={event => {
          dragging.current = true
          event.currentTarget.setPointerCapture?.(event.pointerId)
          recenterAt(event)
        }}
        onPointerMove={event => {
          if (dragging.current) recenterAt(event)
        }}
        onPointerUp={() => {
          dragging.current = false
        }}
      >
        <canvas ref={canvasRef} width={WORLD_SIZE} height={WORLD_SIZE} className="block" style={{ width: SIZE, height: SIZE }} />
        <div
          data-testid="minimap-viewport"
          className="pointer-events-none absolute border-2 border-amber"
          style={rect}
        />
      </div>
      <button
        type="button"
        className="mt-1 block w-full cursor-pointer text-center text-caption text-label hover:text-amber"
        onClick={() => setHidden(true)}
      >
        Masquer la minicarte
      </button>
    </div>
  )
}
