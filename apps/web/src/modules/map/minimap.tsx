import React, { useEffect, useRef, useState } from 'react'
import { Coordinates, VisionSource, WORLD_SIZE, WorldEventView } from '@eoneom/api-client'
import { trackOf } from '@server-core/world-event/drift'
import { regionOutline } from '@server-core/world-event/region-shape'

import { DANGER_COLOR, PRIVATE_SITE_OUTLINE, RELATION_STYLES } from '#map/helper'
import { reliefImage, visionWash } from '#map/layers/terrain'
import { WorldTerrainGrid } from '#map/relief'
import { MapPoint, MapWindow } from '#map/viewport'
import { EVENT_POSITION_REFRESH_MS, MIST_COLOR, STORM_COLOR, TRACK_COLOR } from '#map/layers/events'
import { useNow } from '#hook/now'
import { eventRegion, eventShapeAt, isDriftingEvent } from '#world-event/drift'

/** Half a CSS pixel per cell on the 400 × 400 continent (slice 055): the canvas keeps one pixel per cell. */
const CELL_PX = 0.5
const SIZE = WORLD_SIZE * CELL_PX

interface Props {
  view: MapWindow
  /** The shaded relief of the main map, reused (slice 055). */
  grid: WorldTerrainGrid | undefined
  /** Own and allies' vision sources (slice 064): Cartographié cells outside them are dimmed. */
  vision: readonly VisionSource[] | undefined
  own: Coordinates[]
  allied: Coordinates[]
  /** Targets of incoming attacks (red ring). */
  threatened: Coordinates[]
  /** The viewer's private sites as gold dots (slice 049); public sites are left out (density). */
  privateSites?: Coordinates[]
  /** World event regions (outlines where they stand now, plus the remaining track of a drifting cloud) and points (dots), slices 053 / 071. */
  eventRegions?: WorldEventView[]
  eventPoints?: Coordinates[]
  onRecenter: (center: MapPoint) => void
}

/**
 * Minimap of the whole world (slices 044 / 055 / 064): plain 2D canvas with the main map's relief, parchment on Inconnu
 * cells, dimmed on Cartographié ones, full on En vue ones, own (amber) and
 * allied (green) locations, incoming attack targets (red ring). The visible window is an HTML rectangle on top;
 * clicking or dragging recentres the main map.
 */
const NO_REGIONS: NonNullable<Props['eventRegions']> = []
const NO_POINTS: Coordinates[] = []

export const MapMinimap: React.FC<Props> = ({ view, grid, vision, own, allied, threatened, privateSites = [], eventRegions = NO_REGIONS, eventPoints = NO_POINTS, onRecenter }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [ hidden, setHidden ] = useState(false)
  const dragging = useRef(false)
  // Drifting clouds move: redraw every 5 s while one is shown (slice 071), never otherwise.
  const tick = useNow(EVENT_POSITION_REFRESH_MS)
  const now = eventRegions.some(isDriftingEvent) ? tick : 0

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    ctx.fillStyle = '#16110d'
    ctx.fillRect(0, 0, WORLD_SIZE, WORLD_SIZE)
    const relief = grid ? reliefImage(grid).canvas : null
    if (relief) ctx.drawImage(relief, 0, 0)
    const wash = grid && vision ? visionWash(grid, vision) : null
    if (wash) ctx.drawImage(wash, 0, 0)
    const dot = (coordinates: Coordinates, color: string) => {
      ctx.fillStyle = color
      ctx.fillRect(coordinates.x - 3, WORLD_SIZE - coordinates.y - 2, 5, 5)
    }
    allied.forEach(coordinates => dot(coordinates, RELATION_STYLES.ally.fill))
    own.forEach(coordinates => dot(coordinates, RELATION_STYLES.mine.fill))
    privateSites.forEach(coordinates => dot(coordinates, PRIVATE_SITE_OUTLINE))
    const trace = (points: Coordinates[], close: boolean) => {
      // A cell centre (x, y) sits at pixel (x − 0.5, WORLD_SIZE − y + 0.5).
      ctx.beginPath()
      points.forEach((point, index) => {
        const px = point.x - 0.5
        const py = WORLD_SIZE - point.y + 0.5
        if (index === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      })
      if (close) ctx.closePath()
      ctx.stroke()
    }
    const at = now || Date.now()
    for (const event of eventRegions) {
      const shape = eventShapeAt(event, at)
      const region = eventRegion(event)
      if (!shape || !region) continue
      // The organic outline of slice 053 regions, where the cloud stands now (slice 071).
      ctx.strokeStyle = event.code === 'radioactive_storm' ? STORM_COLOR : MIST_COLOR
      ctx.lineWidth = 2
      trace(regionOutline(shape, 48), true)
      if (isDriftingEvent(event)) {
        // The remaining track as a thin line.
        ctx.strokeStyle = TRACK_COLOR
        ctx.lineWidth = 1
        trace(trackOf(region, event.starts_at, event.ends_at, 16, at), false)
      }
    }
    eventPoints.forEach(coordinates => dot(coordinates, '#7dcea0'))
    ctx.strokeStyle = DANGER_COLOR
    ctx.lineWidth = 3
    for (const coordinates of threatened) {
      ctx.beginPath()
      ctx.arc(coordinates.x - 0.5, WORLD_SIZE - coordinates.y + 0.5, 9, 0, Math.PI * 2)
      ctx.stroke()
    }
  }, [ grid, vision, own, allied, threatened, privateSites, eventRegions, eventPoints, hidden, now ])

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
        className="frame frame--compact px-3 py-1.5 text-meta text-amber hover:text-ink"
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
    <div className="frame frame--compact shrink-0 p-1">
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
