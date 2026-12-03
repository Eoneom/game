import React from 'react'
import type Konva from 'konva'
import { Group, Shape } from 'react-konva'
import type { WorldEventView } from '@eoneom/api-client'
import { regionOutline } from '@server-core/world-event/region-shape'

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

type StagePoint = { px: number, py: number }

/** Region outline (slice 053, organic since the square read too artificial), in stage pixels. */
const regionPath = (region: NonNullable<WorldEventView['region']>, view: MapWindow): StagePoint[] =>
  regionOutline(region).map(point => worldToStage(point, view))

const tracePath = (ctx: Ctx, points: StagePoint[]) => {
  ctx.beginPath()
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.px, point.py)
    else ctx.lineTo(point.px, point.py)
  })
  ctx.closePath()
}

const drawStorm = (ctx: Ctx, points: StagePoint[]) => {
  const xs = points.map(point => point.px)
  const ys = points.map(point => point.py)
  const left = Math.min(...xs)
  const top = Math.min(...ys)
  const size = Math.max(Math.max(...xs) - left, Math.max(...ys) - top)
  ctx.save()
  tracePath(ctx, points)
  ctx.clip()
  ctx.globalAlpha = 0.25
  ctx.strokeStyle = STORM_COLOR
  ctx.lineWidth = 2
  ctx.beginPath()
  for (let offset = -size; offset < size; offset += 10) {
    ctx.moveTo(left + offset, top + size)
    ctx.lineTo(left + offset + size, top)
  }
  ctx.stroke()
  ctx.restore()
  ctx.save()
  ctx.globalAlpha = 0.8
  ctx.strokeStyle = STORM_COLOR
  ctx.lineWidth = 2
  tracePath(ctx, points)
  ctx.stroke()
  ctx.restore()
}

/** Mist: a flat grey veil with a soft, feathered edge, like a bank of fog. */
const drawMist = (ctx: Ctx, points: StagePoint[], cellSize: number) => {
  ctx.save()
  ctx.globalAlpha = 0.35
  ctx.fillStyle = MIST_COLOR
  ctx.shadowColor = MIST_COLOR
  ctx.shadowBlur = Math.max(6, cellSize * 1.5)
  tracePath(ctx, points)
  ctx.fill()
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
            const points = regionPath(event.region!, view)
            if (event.code === 'radioactive_storm') drawStorm(ctx, points)
            else drawMist(ctx, points, view.cellSize)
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
