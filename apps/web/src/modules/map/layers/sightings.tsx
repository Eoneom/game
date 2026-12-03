import React from 'react'
import type Konva from 'konva'
import { Group, Shape } from 'react-konva'
import type { Coordinates, WorldSightingStack } from '@eoneom/api-client'

import { LABEL_FONT, RELATION_GLYPH_MIN_RADIUS, RELATION_STYLES, relationGlyph } from '#map/helper'
import { MapWindow, isInBounds, worldToStage } from '#map/viewport'

/** An own reconnaissance on the map: its cell and how many troops hold it. */
interface MapReconnaissance {
  id: string
  coordinates: Coordinates
  count: number
}

interface Props {
  view: MapWindow
  /** Foreign stacks on En vue cells (no count, no composition). */
  stacks: WorldSightingStack[]
  reconnaissances: MapReconnaissance[]
  /** The viewer's faction colour. */
  ownColor: string
}

/**
 * Troops in the field (slice 064 §12), in the scene layer: own reconnaissances as a scout's eye with their stack
 * size, foreign stacks in view as a small banner in the owner's relation colour, with the relation glyph when large
 * enough (no colour-only cue).
 */
export const SightingsLayer: React.FC<Props> = ({ view, stacks, reconnaissances, ownColor }) => (
  <Group listening={false}>
    <Shape
      listening={false}
      perfectDrawEnabled={false}
      sceneFunc={(context: Konva.Context) => {
        const ctx = context._context
        const size = Math.max(4, Math.min(12, view.cellSize * 0.3))

        for (const stack of stacks) {
          if (!isInBounds(stack.coordinates, view.range)) continue
          const { px, py } = worldToStage(stack.coordinates, view)
          const style = RELATION_STYLES[stack.relation]
          // Pole and pennant, offset to the cell's top-left so a settlement marker never hides it.
          const x = px - size * 0.6
          const y = py + size * 0.8
          ctx.beginPath()
          ctx.moveTo(x, y)
          ctx.lineTo(x, y - size * 2)
          ctx.strokeStyle = '#14100c'
          ctx.lineWidth = 2
          ctx.stroke()
          ctx.beginPath()
          ctx.moveTo(x, y - size * 2)
          ctx.lineTo(x + size * 1.4, y - size * 1.5)
          ctx.lineTo(x, y - size)
          ctx.closePath()
          ctx.fillStyle = style.fill
          ctx.fill()
          ctx.strokeStyle = style.stroke
          ctx.lineWidth = 1.5
          ctx.stroke()
          if (size >= RELATION_GLYPH_MIN_RADIUS) {
            const glyph = relationGlyph(stack.relation, x + size * 0.5, y - size * 1.5, size * 0.3)
            ctx.beginPath()
            for (const [ x1, y1, x2, y2 ] of glyph.lines) {
              ctx.moveTo(x1, y1)
              ctx.lineTo(x2, y2)
            }
            ctx.strokeStyle = style.stroke
            ctx.stroke()
          }
        }

        for (const post of reconnaissances) {
          if (!isInBounds(post.coordinates, view.range)) continue
          const { px, py } = worldToStage(post.coordinates, view)
          // A scout's eye: an almond with a pupil, in the viewer's colour.
          ctx.beginPath()
          ctx.moveTo(px - size, py)
          ctx.quadraticCurveTo(px, py - size, px + size, py)
          ctx.quadraticCurveTo(px, py + size, px - size, py)
          ctx.closePath()
          ctx.fillStyle = ownColor
          ctx.fill()
          ctx.strokeStyle = '#14100c'
          ctx.lineWidth = 1.5
          ctx.stroke()
          ctx.beginPath()
          ctx.arc(px, py, size * 0.3, 0, Math.PI * 2)
          ctx.fillStyle = '#14100c'
          ctx.fill()
          if (view.cellSize >= 24) {
            ctx.font = LABEL_FONT
            ctx.textAlign = 'left'
            ctx.textBaseline = 'middle'
            ctx.lineWidth = 3
            ctx.strokeStyle = 'rgba(20, 16, 12, 0.85)'
            ctx.strokeText(String(post.count), px + size + 3, py)
            ctx.fillStyle = '#f5ead0'
            ctx.fillText(String(post.count), px + size + 3, py)
          }
        }
      }}
    />
  </Group>
)
