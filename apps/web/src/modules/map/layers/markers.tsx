import React from 'react'
import type Konva from 'konva'
import { Group, Shape } from 'react-konva'

import { allianceDisplayName } from '#alliance/translations'
import { CURRENT_LOCATION_RING, LABEL_FONT, RELATION_GLYPH_MIN_RADIUS, RELATION_STYLES, relationGlyph } from '#map/helper'
import { ScreenMarker } from '#map/markers'

const STALE_ALPHA = 0.5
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
 * A settlement remembered from a sighting (slice 064) is faded with a dashed outline; its glyph stays.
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
