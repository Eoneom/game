import React from 'react'
import type Konva from 'konva'
import { Group, Shape } from 'react-konva'
import type { WorldEventView } from '@eoneom/api-client'

import { MapWindow, worldToStage } from '#map/viewport'

/** Storm hatch and border (danger), mist flat grey (slice 053 « Map »). */
export const STORM_COLOR = '#ff6a55'
export const MIST_COLOR = '#b9b4ab'
export const EVENT_POINT_COLOR = '#7dcea0'

interface Props {
  view: MapWindow
  events: WorldEventView[]
}

type Ctx = CanvasRenderingContext2D

/** Region square (clipped by the canvas), in stage pixels. */
const regionRect = (region: NonNullable<WorldEventView['region']>, view: MapWindow) => {
  const topLeft = worldToStage({ x: region.center.x - region.radius - 0.5, y: region.center.y + region.radius + 0.5 }, view)
  const side = (region.radius * 2 + 1) * view.cellSize
  return { x: topLeft.px, y: topLeft.py, side }
}

const drawStorm = (ctx: Ctx, rect: { x: number, y: number, side: number }) => {
  ctx.save()
  ctx.beginPath()
  ctx.rect(rect.x, rect.y, rect.side, rect.side)
  ctx.clip()
  ctx.globalAlpha = 0.25
  ctx.strokeStyle = STORM_COLOR
  ctx.lineWidth = 2
  ctx.beginPath()
  for (let offset = -rect.side; offset < rect.side; offset += 10) {
    ctx.moveTo(rect.x + offset, rect.y + rect.side)
    ctx.lineTo(rect.x + offset + rect.side, rect.y)
  }
  ctx.stroke()
  ctx.restore()
  ctx.save()
  ctx.globalAlpha = 0.8
  ctx.strokeStyle = STORM_COLOR
  ctx.lineWidth = 2
  ctx.strokeRect(rect.x, rect.y, rect.side, rect.side)
  ctx.restore()
}

const drawMist = (ctx: Ctx, rect: { x: number, y: number, side: number }) => {
  ctx.save()
  ctx.globalAlpha = 0.35
  ctx.fillStyle = MIST_COLOR
  ctx.fillRect(rect.x, rect.y, rect.side, rect.side)
  ctx.restore()
}

/** Caravan (diamond), convoy (crate), relic site (pick): one vector icon on the event's cell. */
const drawPoint = (ctx: Ctx, code: string, cx: number, cy: number, size: number) => {
  const h = size / 2
  ctx.save()
  ctx.fillStyle = EVENT_POINT_COLOR
  ctx.strokeStyle = '#1a140f'
  ctx.lineWidth = Math.max(1, size / 10)
  ctx.beginPath()
  if (code === 'merchant_caravan') {
    ctx.moveTo(cx, cy - h)
    ctx.lineTo(cx + h, cy)
    ctx.lineTo(cx, cy + h)
    ctx.lineTo(cx - h, cy)
    ctx.closePath()
  } else if (code === 'crashed_convoy') {
    ctx.rect(cx - h * 0.8, cy - h * 0.6, h * 1.6, h * 1.2)
    ctx.moveTo(cx - h * 0.8, cy - h * 0.6)
    ctx.lineTo(cx + h * 0.8, cy + h * 0.6)
  } else {
    ctx.moveTo(cx - h, cy + h)
    ctx.lineTo(cx + h * 0.3, cy - h * 0.3)
    ctx.lineTo(cx + h, cy - h)
    ctx.lineTo(cx + h * 0.2, cy)
    ctx.closePath()
  }
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}

/** « Événements » layer (slice 053): environmental regions under the markers, then the event points. */
export const EventsLayer: React.FC<Props> = ({ view, events }) => {
  const regions = events.filter(event => event.region)
  const points = events.filter(event => event.point && !event.region)
  return (
    <Group listening={false}>
      {regions.map(event => (
        <Shape
          key={event.id}
          sceneFunc={(context: Konva.Context) => {
            const ctx = context._context as Ctx
            const rect = regionRect(event.region!, view)
            if (event.code === 'radioactive_storm') drawStorm(ctx, rect)
            else drawMist(ctx, rect)
          }}
        />
      ))}
      {points.map(event => (
        <Shape
          key={event.id}
          sceneFunc={(context: Konva.Context) => {
            const ctx = context._context as Ctx
            const { px, py } = worldToStage(event.point!, view)
            drawPoint(ctx, event.code, px, py, Math.max(10, view.cellSize * 0.7))
          }}
        />
      ))}
    </Group>
  )
}
