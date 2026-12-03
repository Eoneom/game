import React from 'react'
import type Konva from 'konva'
import { Group, Shape } from 'react-konva'
import type { Coordinates, FieldPostKind, FieldPostStance, WorldSightingStack } from '@eoneom/api-client'

import { LABEL_FONT, RELATION_GLYPH_MIN_RADIUS, RELATION_STYLES, relationGlyph } from '#map/helper'
import { MapWindow, isInBounds, worldToStage } from '#map/viewport'

/** An own field post on the map (slices 064 / 068): its cell, kind, stance and how many troops hold it. */
interface MapPost {
  id: string
  coordinates: Coordinates
  count: number
  kind: FieldPostKind
  stance: FieldPostStance
}

/** A dashed ring around a cell: an ambush (own or spotted). */
const ambushRing = (ctx: CanvasRenderingContext2D, px: number, py: number, radius: number, color: string): void => {
  ctx.save()
  ctx.beginPath()
  ctx.setLineDash([ 3, 3 ])
  ctx.arc(px, py, radius, 0, Math.PI * 2)
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.restore()
}

interface Props {
  view: MapWindow
  /** Foreign stacks on En vue cells (no count, no composition). */
  stacks: WorldSightingStack[]
  posts: MapPost[]
  /** The viewer's faction colour. */
  ownColor: string
}

/**
 * Troops in the field (slices 064 §12 / 068 §15), in the scene layer: own posts by stance with their stack size
 * (reconnaissance: a scout's eye; halt: a flag; ambush: a dashed ring; interception: a target), foreign stacks in view
 * as a small banner in the owner's relation colour with the relation glyph when large enough, ambushes ringed.
 */
export const SightingsLayer: React.FC<Props> = ({ view, stacks, posts, ownColor }) => (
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
          if (stack.stance === 'ambush') ambushRing(ctx, px, py, size * 1.8, style.stroke)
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

        for (const post of posts) {
          if (!isInBounds(post.coordinates, view.range)) continue
          const { px, py } = worldToStage(post.coordinates, view)
          if (post.kind === 'reconnaissance' && post.stance === 'hold') {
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
          } else {
            // A halt flag in the viewer's colour.
            ctx.beginPath()
            ctx.moveTo(px - size * 0.5, py + size)
            ctx.lineTo(px - size * 0.5, py - size)
            ctx.strokeStyle = '#14100c'
            ctx.lineWidth = 2
            ctx.stroke()
            ctx.beginPath()
            ctx.rect(px - size * 0.5, py - size, size * 1.3, size * 0.9)
            ctx.fillStyle = ownColor
            ctx.fill()
            ctx.strokeStyle = '#14100c'
            ctx.lineWidth = 1.5
            ctx.stroke()
          }
          if (post.stance === 'ambush') ambushRing(ctx, px, py, size * 1.6, ownColor)
          if (post.stance === 'intercept') {
            // A target: ring and cross hairs.
            ctx.beginPath()
            ctx.arc(px, py, size * 1.6, 0, Math.PI * 2)
            ctx.moveTo(px - size * 2, py)
            ctx.lineTo(px - size * 1.2, py)
            ctx.moveTo(px + size * 1.2, py)
            ctx.lineTo(px + size * 2, py)
            ctx.moveTo(px, py - size * 2)
            ctx.lineTo(px, py - size * 1.2)
            ctx.moveTo(px, py + size * 1.2)
            ctx.lineTo(px, py + size * 2)
            ctx.strokeStyle = ownColor
            ctx.lineWidth = 2
            ctx.stroke()
          }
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
