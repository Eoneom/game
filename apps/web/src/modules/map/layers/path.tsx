import React from 'react'
import type Konva from 'konva'
import { Layer, Shape } from 'react-konva'

import { MapWindow, worldToStage } from '#map/viewport'

/** A route to draw: turn points `[x, y]` through cell centres (slice 055 §8). */
export interface MapPath {
  key: string
  points: [number, number][]
  color: string
  /** The planned route of the send wizard is dashed; a movement's route is solid. */
  dashed?: boolean
}

interface Props {
  view: MapWindow
  paths: MapPath[]
}

/** Stage polyline of a path, in pixels. */
export const pathPolyline = (points: [number, number][], view: MapWindow): { x: number; y: number }[] =>
  points.map(([ x, y ]) => {
    const { px, py } = worldToStage({ x, y }, view)
    return { x: px, y: py }
  })

/**
 * Routes on the map (slice 055 §8): the planned path of the send wizard and the path of the selected or hovered
 * movement, a dark casing under a coloured line, width with the zoom.
 */
export const PathLayer: React.FC<Props> = ({ view, paths }) => (
  <Layer listening={false}>
    <Shape
      listening={false}
      perfectDrawEnabled={false}
      sceneFunc={(context: Konva.Context) => {
        const ctx = context._context
        const width = Math.max(2, Math.min(6, view.cellSize * 0.18))
        ctx.lineJoin = 'round'
        ctx.lineCap = 'round'
        for (const path of paths) {
          if (path.points.length < 2) continue
          const line = pathPolyline(path.points, view)
          const trace = () => {
            ctx.beginPath()
            ctx.moveTo(line[0].x, line[0].y)
            for (const point of line.slice(1)) ctx.lineTo(point.x, point.y)
          }
          trace()
          ctx.setLineDash?.([])
          ctx.strokeStyle = 'rgba(20, 16, 12, 0.8)'
          ctx.lineWidth = width + 3
          ctx.stroke()
          trace()
          ctx.setLineDash?.(path.dashed ? [ width * 2.5, width * 1.8 ] : [])
          ctx.strokeStyle = path.color
          ctx.lineWidth = width
          ctx.stroke()
          ctx.setLineDash?.([])
          const end = line[line.length - 1]
          ctx.beginPath()
          ctx.arc(end.x, end.y, width + 1.5, 0, Math.PI * 2)
          ctx.fillStyle = path.color
          ctx.fill()
        }
      }}
    />
  </Layer>
)
