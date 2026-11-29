import React from 'react'
import type Konva from 'konva'
import { Group, Shape } from 'react-konva'
import type { Coordinates } from '@eoneom/api-client'

import { TERRAFORM_MARK_COLOR } from '#map/helper'
import { MapWindow, isInBounds, worldToStage } from '#map/viewport'

interface Props {
  view: MapWindow
  /** Explored cells whose coefficients were raised by terraforming (slice 060). */
  cells: Coordinates[]
}

const GEAR_TEETH = 6

/**
 * Leaf-and-gear mark in the cell's top-left corner: a small gear with a leaf growing from it, 22 % of the cell, at
 * least 6 px.
 */
const drawTerraformMark = (ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number): void => {
  const r = size / 2
  // Gear: a ring of teeth around a hollow hub.
  ctx.beginPath()
  for (let index = 0; index < GEAR_TEETH * 2; index += 1) {
    const angle = (index / (GEAR_TEETH * 2)) * Math.PI * 2
    const radius = index % 2 === 0 ? r : r * 0.72
    ctx.lineTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius)
  }
  ctx.closePath()
  ctx.moveTo(cx + r * 0.32, cy)
  ctx.arc(cx, cy, r * 0.32, 0, Math.PI * 2, true)
  ctx.fillStyle = TERRAFORM_MARK_COLOR
  ctx.fill('evenodd')
  ctx.strokeStyle = '#1b2a12'
  ctx.lineWidth = 1
  ctx.stroke()
  // Leaf out of the hub, toward the top-right.
  ctx.beginPath()
  ctx.moveTo(cx, cy)
  ctx.quadraticCurveTo(cx + r * 0.2, cy - r * 1.5, cx + r * 1.3, cy - r * 1.3)
  ctx.quadraticCurveTo(cx + r * 1.4, cy - r * 0.2, cx, cy)
  ctx.fillStyle = TERRAFORM_MARK_COLOR
  ctx.fill()
  ctx.stroke()
}

/** Terraformed cells the viewer explored, marked in the scene layer (keeps the four Konva layers, commit 82bd028). */
export const TerraformLayer: React.FC<Props> = ({ view, cells }) => (
  <Group listening={false}>
    <Shape
      listening={false}
      perfectDrawEnabled={false}
      sceneFunc={(context: Konva.Context) => {
        const ctx = context._context
        const cell = view.cellSize
        const size = Math.max(6, cell * 0.22)
        for (const coordinates of cells) {
          if (!isInBounds(coordinates, view.range)) continue
          const { px, py } = worldToStage(coordinates, view)
          drawTerraformMark(ctx, px - cell / 2 + size / 2 + 2, py - cell / 2 + size / 2 + 2, size)
        }
      }}
    />
  </Group>
)
