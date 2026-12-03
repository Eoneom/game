import React from 'react'
import type Konva from 'konva'
import { Group, Shape } from 'react-konva'

import { allianceDisplayName } from '#alliance/translations'
import { CURRENT_LOCATION_RING, LABEL_FONT, RELATION_GLYPH_MIN_RADIUS, RELATION_STYLES, relationGlyph } from '#map/helper'
import { ScreenMarker } from '#map/markers'

const STALE_ALPHA = 0.5
/** Slice 070: répit shield colour (the « En répit » terminal green). */
export const IMMUNITY_SHIELD_COLOR = '#8fd18a'

/** Occupation ring and flag (slice 070 §11): the occupier's relation colour around the place, a pennant on top. */
const drawOccupation = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, outline: string) => {
  ctx.beginPath()
  ctx.arc(x, y, r + 3, 0, Math.PI * 2)
  ctx.strokeStyle = color
  ctx.lineWidth = 2.5
  ctx.stroke()
  const poleX = x + r * 0.7
  const top = y - r - 3 - Math.max(6, r * 0.9)
  ctx.beginPath()
  ctx.moveTo(poleX, y - r * 0.7)
  ctx.lineTo(poleX, top)
  ctx.strokeStyle = outline
  ctx.lineWidth = 1.5
  ctx.stroke()
  const size = Math.max(4, r * 0.6)
  ctx.beginPath()
  ctx.moveTo(poleX, top)
  ctx.lineTo(poleX + size, top + size * 0.45)
  ctx.lineTo(poleX, top + size * 0.9)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
  ctx.strokeStyle = outline
  ctx.lineWidth = 1
  ctx.stroke()
}

/** A small shield under the place while it is in its répit (slice 070 §7). */
const drawShield = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  const size = Math.max(4, r * 0.55)
  const cx = x - r * 0.8
  const cy = y + r * 0.6
  ctx.beginPath()
  ctx.moveTo(cx - size, cy - size)
  ctx.lineTo(cx + size, cy - size)
  ctx.lineTo(cx + size, cy)
  ctx.quadraticCurveTo(cx + size, cy + size, cx, cy + size * 1.4)
  ctx.quadraticCurveTo(cx - size, cy + size, cx - size, cy)
  ctx.closePath()
  ctx.fillStyle = IMMUNITY_SHIELD_COLOR
  ctx.fill()
  ctx.strokeStyle = '#1f3d1c'
  ctx.lineWidth = 1
  ctx.stroke()
}
const STALE_DASH = [ 3, 3 ]

interface Props {
  markers: ScreenMarker[]
  /** City names on the stage from zoom level 1 to 3 (cells ≥ 40 px); otherwise on hover only. */
  showLabels: boolean
}

/**
 * Settlement markers in one shape (slice 044): cities as filled circles sized by their level bucket, permanent
 * outposts as diamonds, temporary ones as hollow diamonds, an amber ring on the current location. A glyph inside tells
 * the relation without colour (accessibility pass): point (yours), plus (alliance), bar (faction), cross (enemy), square (system).
 * A settlement remembered from a sighting (slice 064) is faded with a dashed outline; its glyph stays. An occupied place
 * gets a ring and a pennant in the occupier's relation colour, a place in its répit a small shield (slice 070).
 */
export const MarkersLayer: React.FC<Props> = ({ markers, showLabels }) => (
  <Group listening={false}>
    <Shape
      listening={false}
      perfectDrawEnabled={false}
      sceneFunc={(context: Konva.Context) => {
        const ctx = context._context
        // Relation glyphs (plus, cross, bar, dot, square), batched by colour: one stroke and one fill per colour.
        const glyphs = new Map<string, { lines: number[][], dots: number[][] }>()
        for (const marker of markers) {
          const style = RELATION_STYLES[marker.relation]
          const { x, y } = marker.center
          const r = marker.radius
          ctx.globalAlpha = marker.stale ? STALE_ALPHA : 1
          ctx.setLineDash(marker.stale ? STALE_DASH : [])
          ctx.beginPath()
          if (marker.kind === 'city') {
            ctx.arc(x, y, r, 0, Math.PI * 2)
          } else {
            ctx.moveTo(x, y - r)
            ctx.lineTo(x + r, y)
            ctx.lineTo(x, y + r)
            ctx.lineTo(x - r, y)
            ctx.closePath()
          }
          if (marker.kind === 'outpost' && marker.hollow) {
            ctx.strokeStyle = style.fill
            ctx.lineWidth = 3
            ctx.stroke()
          } else {
            ctx.fillStyle = style.fill
            ctx.fill()
            ctx.strokeStyle = style.stroke
            ctx.lineWidth = 2
            ctx.stroke()
          }
          ctx.globalAlpha = 1
          ctx.setLineDash([])
          if (r >= RELATION_GLYPH_MIN_RADIUS) {
            const color = marker.kind === 'outpost' && marker.hollow ? style.fill : style.stroke
            const glyph = relationGlyph(marker.relation, x, y, r * (marker.kind === 'city' ? 0.45 : 0.35))
            const batch = glyphs.get(color) ?? { lines: [], dots: [] }
            batch.lines.push(...glyph.lines)
            if (glyph.dot !== null) batch.dots.push([ x, y, glyph.dot ])
            glyphs.set(color, batch)
          }
          if (marker.current) {
            ctx.beginPath()
            ctx.arc(x, y, r + 5, 0, Math.PI * 2)
            ctx.strokeStyle = CURRENT_LOCATION_RING
            ctx.lineWidth = 2
            ctx.stroke()
          }
          const occupation = marker.marker.occupation
          if (occupation) {
            const occupier = RELATION_STYLES[occupation.relation]
            drawOccupation(ctx, x, y, r, occupier.fill, occupier.stroke)
          } else if (marker.marker.occupation_immune_until) {
            drawShield(ctx, x, y, r)
          }
        }
        ctx.lineCap = 'round'
        for (const [ color, batch ] of glyphs) {
          if (batch.lines.length) {
            ctx.beginPath()
            for (const [ x1, y1, x2, y2 ] of batch.lines) {
              ctx.moveTo(x1, y1)
              ctx.lineTo(x2, y2)
            }
            ctx.strokeStyle = color
            ctx.lineWidth = 2
            ctx.stroke()
          }
          if (batch.dots.length) {
            ctx.beginPath()
            for (const [ x, y, radius ] of batch.dots) {
              ctx.moveTo(x + radius, y)
              ctx.arc(x, y, radius, 0, Math.PI * 2)
            }
            ctx.fillStyle = color
            ctx.fill()
          }
        }
        ctx.lineCap = 'butt'
        if (!showLabels) return
        ctx.font = LABEL_FONT
        ctx.textAlign = 'center'
        ctx.textBaseline = 'top'
        ctx.lineWidth = 3
        ctx.strokeStyle = 'rgba(20, 16, 12, 0.85)'
        for (const marker of markers) {
          if (marker.kind !== 'city') continue
          const label = allianceDisplayName(marker.marker.name, marker.marker.alliance_tag)
          const ly = marker.center.y + marker.radius + 3
          ctx.strokeText(label, marker.center.x, ly)
          ctx.fillStyle = '#f5ead0'
          ctx.fillText(label, marker.center.x, ly)
        }
      }}
    />
  </Group>
)
