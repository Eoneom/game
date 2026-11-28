import React from 'react'
import type Konva from 'konva'
import { Group, Shape } from 'react-konva'
import type { WorldSite } from '@eoneom/api-client'

import { PRIVATE_SITE_OUTLINE, SITE_COLOR } from '#map/helper'
import { MapWindow, isInBounds, worldToStage } from '#map/viewport'

interface Props {
  view: MapWindow
  sites: WorldSite[]
  /** Tier pips under public markers (zoom levels 1–4). */
  showPips: boolean
}

const ICON_COLOR = '#2a1a08'

type Ctx = CanvasRenderingContext2D

/** Small vector icon per site type, drawn in a `size` box centred on (cx, cy). */
const drawIcon = (ctx: Ctx, type: string, cx: number, cy: number, size: number) => {
  const h = size / 2
  ctx.beginPath()
  ctx.fillStyle = ICON_COLOR
  ctx.strokeStyle = ICON_COLOR
  ctx.lineWidth = Math.max(1, size / 8)
  switch (type) {
    case 'bunker': // door
      ctx.moveTo(cx - h * 0.5, cy + h)
      ctx.lineTo(cx - h * 0.5, cy - h * 0.2)
      ctx.arc(cx, cy - h * 0.2, h * 0.5, Math.PI, 0)
      ctx.lineTo(cx + h * 0.5, cy + h)
      ctx.closePath()
      ctx.fill()
      break
    case 'convoy': // truck
      ctx.fillRect(cx - h, cy - h * 0.5, h * 1.2, h)
      ctx.fillRect(cx + h * 0.3, cy - h * 0.2, h * 0.7, h * 0.7)
      ctx.arc(cx - h * 0.5, cy + h * 0.6, h * 0.25, 0, Math.PI * 2)
      ctx.arc(cx + h * 0.6, cy + h * 0.6, h * 0.25, 0, Math.PI * 2)
      ctx.fill()
      break
    case 'tower': // broken tower
      ctx.moveTo(cx - h * 0.4, cy + h)
      ctx.lineTo(cx - h * 0.1, cy - h)
      ctx.lineTo(cx + h * 0.3, cy - h * 0.6)
      ctx.lineTo(cx + h * 0.4, cy + h)
      ctx.closePath()
      ctx.fill()
      break
    case 'laboratory': // flask
      ctx.moveTo(cx - h * 0.2, cy - h)
      ctx.lineTo(cx + h * 0.2, cy - h)
      ctx.lineTo(cx + h * 0.2, cy - h * 0.2)
      ctx.lineTo(cx + h * 0.8, cy + h)
      ctx.lineTo(cx - h * 0.8, cy + h)
      ctx.lineTo(cx - h * 0.2, cy - h * 0.2)
      ctx.closePath()
      ctx.fill()
      break
    case 'grove': // leaf
      ctx.ellipse(cx, cy, h * 0.45, h * 0.9, Math.PI / 4, 0, Math.PI * 2)
      ctx.fill()
      break
    case 'depot': // crate
      ctx.strokeRect(cx - h * 0.8, cy - h * 0.8, h * 1.6, h * 1.6)
      ctx.moveTo(cx - h * 0.8, cy - h * 0.8)
      ctx.lineTo(cx + h * 0.8, cy + h * 0.8)
      ctx.moveTo(cx + h * 0.8, cy - h * 0.8)
      ctx.lineTo(cx - h * 0.8, cy + h * 0.8)
      ctx.stroke()
      break
    case 'ash_altar': // flame
      ctx.moveTo(cx, cy - h)
      ctx.quadraticCurveTo(cx + h, cy, cx, cy + h)
      ctx.quadraticCurveTo(cx - h, cy, cx, cy - h)
      ctx.fill()
      break
    case 'spring': // droplet
      ctx.moveTo(cx, cy - h)
      ctx.lineTo(cx + h * 0.6, cy + h * 0.2)
      ctx.arc(cx, cy + h * 0.3, h * 0.6, 0, Math.PI)
      ctx.closePath()
      ctx.fill()
      break
    case 'dig': // pick
      ctx.moveTo(cx - h * 0.8, cy + h * 0.8)
      ctx.lineTo(cx + h * 0.5, cy - h * 0.5)
      ctx.moveTo(cx - h * 0.2, cy - h * 0.9)
      ctx.quadraticCurveTo(cx + h * 0.6, cy - h * 0.6, cx + h * 0.9, cy + h * 0.2)
      ctx.stroke()
      break
    default: // trace: ✦
      for (let point = 0; point < 8; point += 1) {
        const radius = point % 2 === 0 ? h : h * 0.35
        const angle = (Math.PI / 4) * point - Math.PI / 2
        const x = cx + Math.cos(angle) * radius
        const y = cy + Math.sin(angle) * radius
        if (point === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.closePath()
      ctx.fill()
  }
}

const roundedSquare = (ctx: Ctx, x: number, y: number, size: number) => {
  const radius = size * 0.2
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + size, y, x + size, y + size, radius)
  ctx.arcTo(x + size, y + size, x, y + size, radius)
  ctx.arcTo(x, y + size, x, y, radius)
  ctx.arcTo(x, y, x + size, y, radius)
  ctx.closePath()
}

/**
 * « Sites » layer (slice 049), one shape between the overlays and the settlement markers: an ochre rounded square
 * (34 % of the cell) with a type icon; private sites get a gold double outline; visited public sites are faded; tier
 * pips under public markers when zoomed in.
 */
export const SitesLayer: React.FC<Props> = ({ view, sites, showPips }) => (
  <Group listening={false}>
    <Shape
      listening={false}
      perfectDrawEnabled={false}
      sceneFunc={(context: Konva.Context) => {
        const ctx = context._context
        const cell = view.cellSize
        const size = Math.max(7, cell * 0.34)
        for (const site of sites) {
          if (!isInBounds(site.coordinates, view.range)) continue
          const { px, py } = worldToStage(site.coordinates, view)
          const x = px - size / 2
          const y = py - size / 2
          ctx.save()
          ctx.globalAlpha = site.visited_by_me ? 0.5 : 1
          roundedSquare(ctx, x, y, size)
          ctx.fillStyle = SITE_COLOR
          ctx.fill()
          const is_private = site.kind === 'trace' || site.kind === 'dig'
          if (is_private) {
            ctx.strokeStyle = PRIVATE_SITE_OUTLINE
            ctx.lineWidth = 1.5
            ctx.stroke()
            roundedSquare(ctx, x - 3, y - 3, size + 6)
            ctx.stroke()
          } else {
            ctx.strokeStyle = '#3d2608'
            ctx.lineWidth = 1
            ctx.stroke()
          }
          if (site.kind === 'surfacing') {
            ctx.beginPath()
            ctx.strokeStyle = SITE_COLOR
            ctx.lineWidth = 2
            ctx.arc(px, py, size * 0.9, 0, Math.PI * 2)
            ctx.stroke()
          }
          drawIcon(ctx, site.type, px, py, size * 0.6)
          if (showPips && site.tier) {
            const pip = Math.max(1.5, size * 0.08)
            for (let index = 0; index < site.tier; index += 1) {
              ctx.beginPath()
              ctx.fillStyle = SITE_COLOR
              ctx.arc(px + (index - (site.tier - 1) / 2) * pip * 3, y + size + pip * 2, pip, 0, Math.PI * 2)
              ctx.fill()
            }
          }
          ctx.restore()
        }
      }}
    />
  </Group>
)
