import React, { useEffect, useRef, useState } from 'react'
import type Konva from 'konva'
import { Layer, Shape } from 'react-konva'
import { MovementAction, WorldSightingMovement } from '@eoneom/api-client'

import { DANGER_COLOR, INCOMING_STYLE, LABEL_FONT, MOVEMENT_STYLES, RELATION_STYLES } from '#map/helper'
import { liveStretches, stretchPosition } from '#map/sightings'
import { MapArrow, MapIncomingRing, formatCountdown } from '#map/movements'
import { movementTokens } from '#map/token'
import { MapWindow, isInBounds, worldToStage } from '#map/viewport'

/** Under reduced motion, tokens jump once per second instead of moving every frame (slice 057 §8). */
const REDUCED_MOTION_TICK_MS = 1000

interface Props {
  view: MapWindow
  stage: { width: number; height: number }
  arrows: MapArrow[]
  rings: MapIncomingRing[]
  /** ETA labels on every token at zoom levels 1–4; farther only on the hovered or selected one. */
  showAllEta: boolean
  hoveredId: string | null
  selectedId: string | null
  /** Disc colour of the viewer's own tokens: their faction colour. */
  ownColor: string
  /** Foreign movements in the viewer's vision (slice 064), drawn along their visible stretches only. */
  sightings?: WorldSightingMovement[]
}

const NO_SIGHTINGS: WorldSightingMovement[] = []
/** Sighted tokens are neutral grey with a ring in the owner's relation colour: they carry no action. */
const SIGHTED_FILL = '#8f8778'

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Action glyph inside a token, drawn in the current stroke style around (x, y). */
const drawGlyph = (ctx: CanvasRenderingContext2D, style: MapArrow['style'], x: number, y: number, r: number) => {
  const s = r * 0.5
  ctx.beginPath()
  switch (style) {
  case 'incoming':
  case MovementAction.ATTACK:
    // Crossed blades.
    ctx.moveTo(x - s, y - s)
    ctx.lineTo(x + s, y + s)
    ctx.moveTo(x + s, y - s)
    ctx.lineTo(x - s, y + s)
    break
  case MovementAction.REINFORCE:
  case MovementAction.SUPPORT:
    ctx.moveTo(x - s, y)
    ctx.lineTo(x + s, y)
    ctx.moveTo(x, y - s)
    ctx.lineTo(x, y + s)
    break
  case MovementAction.TRANSPORT:
  case MovementAction.CARAVAN:
  case MovementAction.COLLECT:
    ctx.rect(x - s * 0.8, y - s * 0.7, s * 1.6, s * 1.4)
    break
  case MovementAction.SPY:
    ctx.arc(x, y, s * 0.55, 0, Math.PI * 2)
    break
  case MovementAction.EXPLORE:
    ctx.moveTo(x, y - s)
    ctx.lineTo(x + s, y)
    ctx.lineTo(x, y + s)
    ctx.lineTo(x - s, y)
    ctx.closePath()
    break
  case MovementAction.TERRAFORM:
    // Leaf (slice 060): an arc and its rib.
    ctx.moveTo(x - s, y + s)
    ctx.quadraticCurveTo(x - s, y - s, x + s, y - s)
    ctx.quadraticCurveTo(x + s, y + s, x - s, y + s)
    ctx.lineTo(x + s * 0.4, y - s * 0.4)
    break
  case MovementAction.EXCHANGE:
    ctx.moveTo(x - s, y - s * 0.4)
    ctx.lineTo(x + s, y - s * 0.4)
    ctx.moveTo(x - s, y + s * 0.4)
    ctx.lineTo(x + s, y + s * 0.4)
    break
  case MovementAction.BASE:
  default:
    // Chevron back home (settling and return trips).
    ctx.moveTo(x + s * 0.4, y - s)
    ctx.lineTo(x - s * 0.6, y)
    ctx.lineTo(x + s * 0.4, y + s)
    break
  }
  ctx.stroke()
}

const drawLabel = (ctx: CanvasRenderingContext2D, label: string, x: number, y: number, color: string, align: CanvasTextAlign, baseline: CanvasTextBaseline) => {
  ctx.font = LABEL_FONT
  ctx.textAlign = align
  ctx.textBaseline = baseline
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(20, 16, 12, 0.85)'
  ctx.strokeText(label, x, y)
  ctx.fillStyle = color
  ctx.fillText(label, x, y)
}

/**
 * Movements in one shape (slices 044, 057): a token per movement travelling along its stored path, the path ahead as
 * a thin dashed line, the ETA next to the token; incoming attacks at Détection 1 as a pulsing ring on the target.
 * The layer redraws every animation frame (once per second under reduced motion); nothing else redraws on it.
 */
export const MovementsLayer: React.FC<Props> = ({ view, stage, arrows, rings, showAllEta, hoveredId, selectedId, ownColor, sightings = NO_SIGHTINGS }) => {
  const layerRef = useRef<Konva.Layer>(null)
  const [ reduced ] = useState(prefersReducedMotion)
  const animated = arrows.length > 0 || rings.length > 0 || sightings.length > 0

  useEffect(() => {
    if (!animated) return
    if (reduced) {
      const timer = setInterval(() => layerRef.current?.batchDraw(), REDUCED_MOTION_TICK_MS)
      return () => clearInterval(timer)
    }
    let frame = requestAnimationFrame(function tick() {
      layerRef.current?.batchDraw()
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [ animated, reduced ])

  return (
    <Layer ref={layerRef} listening={false}>
      <Shape
        listening={false}
        perfectDrawEnabled={false}
        sceneFunc={(context: Konva.Context) => {
          const ctx = context._context
          const now = reduced ? Math.floor(Date.now() / REDUCED_MOTION_TICK_MS) * REDUCED_MOTION_TICK_MS : Date.now()
          const pulse = Math.floor(now / 1000) % 2 === 0
          const radius = Math.max(7, Math.min(12, view.cellSize * 0.3))
          const tokens = movementTokens({ arrows, view, stage, now })
          ctx.lineCap = 'round'
          ctx.lineJoin = 'round'

          // Sighted foreign movements (slice 064 §7): the stretch as a faint dotted line, a token while it is on it.
          for (const sighting of sightings) {
            const style = RELATION_STYLES[sighting.relation]
            for (const stretch of liveStretches(sighting.stretches, now)) {
              ctx.setLineDash([ 2, 6 ])
              ctx.strokeStyle = style.fill
              ctx.globalAlpha = 0.7
              ctx.lineWidth = 1.5
              ctx.beginPath()
              stretch.points.forEach(([ x, y ], index) => {
                const { px, py } = worldToStage({ x, y }, view)
                if (index === 0) ctx.moveTo(px, py)
                else ctx.lineTo(px, py)
              })
              ctx.stroke()
              ctx.setLineDash([])
              ctx.globalAlpha = 1
              const position = stretchPosition(stretch, now)
              if (!position) continue
              const { px, py } = worldToStage(position, view)
              ctx.beginPath()
              ctx.arc(px, py, radius * 0.8, 0, Math.PI * 2)
              ctx.fillStyle = SIGHTED_FILL
              ctx.fill()
              ctx.lineWidth = 2.5
              ctx.strokeStyle = style.fill
              ctx.stroke()
            }
          }

          // Paths ahead first, so every token sits on top of every line.
          for (const { arrow, ahead } of tokens) {
            if (ahead.length < 2) continue
            const style = arrow.style === 'incoming' ? INCOMING_STYLE : MOVEMENT_STYLES[arrow.style]
            const emphasized = arrow.id === hoveredId || arrow.id === selectedId
            ctx.setLineDash(arrow.style === 'incoming' ? [ 8, 5 ] : [ 4, 5 ])
            ctx.strokeStyle = style.color
            ctx.globalAlpha = emphasized ? 1 : 0.8
            ctx.lineWidth = arrow.style === 'incoming' ? 2.5 : emphasized ? 2 : 1.5
            ctx.beginPath()
            ctx.moveTo(ahead[0].x, ahead[0].y)
            for (const point of ahead.slice(1)) ctx.lineTo(point.x, point.y)
            ctx.stroke()
            ctx.setLineDash([])
            ctx.globalAlpha = 1
            const end = ahead[ahead.length - 1]
            ctx.beginPath()
            ctx.arc(end.x, end.y, arrow.style === 'incoming' && pulse ? 5 : 3.5, 0, Math.PI * 2)
            ctx.fillStyle = style.color
            ctx.fill()
          }

          for (const { arrow, position } of tokens) {
            const style = arrow.style === 'incoming' ? INCOMING_STYLE : MOVEMENT_STYLES[arrow.style]
            const emphasized = arrow.id === hoveredId || arrow.id === selectedId
            const r = emphasized ? radius + 2 : radius
            ctx.beginPath()
            ctx.arc(position.x, position.y, r, 0, Math.PI * 2)
            ctx.fillStyle = arrow.source === 'incoming' ? DANGER_COLOR : ownColor
            ctx.fill()
            ctx.lineWidth = 2.5
            ctx.strokeStyle = style.color
            ctx.stroke()
            ctx.beginPath()
            ctx.arc(position.x, position.y, r + 1.75, 0, Math.PI * 2)
            ctx.lineWidth = 1.5
            ctx.strokeStyle = '#14100c'
            ctx.stroke()
            ctx.lineWidth = 2
            ctx.strokeStyle = '#14100c'
            drawGlyph(ctx, arrow.style, position.x, position.y, r)

            if (showAllEta || emphasized) {
              const label = arrow.inBattle ? 'Bataille' : arrow.onSite ? 'Sur site' : formatCountdown((arrow.arrive_at - now) / 1000)
              drawLabel(ctx, label, position.x + r + 5, position.y, '#f5ead0', 'left', 'middle')
            }
          }

          for (const ring of rings) {
            if (!isInBounds(ring.destination, view.range)) continue
            const { px, py } = worldToStage(ring.destination, view)
            const ringRadius = Math.max(10, view.cellSize * (pulse ? 0.55 : 0.45))
            ctx.beginPath()
            ctx.arc(px, py, ringRadius, 0, Math.PI * 2)
            ctx.strokeStyle = DANGER_COLOR
            ctx.lineWidth = 3
            ctx.stroke()
            drawLabel(ctx, formatCountdown((ring.arrive_at - now) / 1000), px, py + ringRadius + 2, DANGER_COLOR, 'center', 'top')
          }
        }}
      />
    </Layer>
  )
}
