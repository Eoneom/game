import React, { useMemo } from 'react'
import type Konva from 'konva'
import { Group, Shape } from 'react-konva'
import type { WorldTerritoryDataResponse } from '@eoneom/api-client'

import { RELATION_STYLES } from '#map/helper'
import { MapWindow, worldToStage } from '#map/viewport'
import { type TerritoryBorder, territoryBorders } from '#territory/borders'

/** Fill of a claimed cell: 10 % of the relation colour (slice 065 §6). */
const TERRITORY_FILL_ALPHA = 0.1
const TERRITORY_BORDER_WIDTH = 2
/** From this zoom level onwards, borders only (the fill would tint the whole far view). */
export const TERRITORY_BORDERS_ONLY_ZOOM = 5

interface Props {
  view: MapWindow
  territory: WorldTerritoryDataResponse | undefined
  zoom: number
}

const hexToRgba = (hex: string, alpha: number): string => {
  const value = Number.parseInt(hex.slice(1), 16)
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`
}

/**
 * « Territoires » (slice 065): a 10 % fill and a 2 px border, in the relation colour of the markers, on every cell edge
 * between two owners or an owner and free land; borders only from zoom level 5. One shape in the scene layer, under
 * the markers, so the four Konva layers stay.
 */
export const TerritoryLayer: React.FC<Props> = ({ view, territory, zoom }) => {
  const borders = useMemo<TerritoryBorder[]>(() => territoryBorders(territory?.rows ?? []), [ territory ])
  if (!territory || territory.rows.length === 0) return null
  const colors = territory.owners.map(owner => RELATION_STYLES[owner.relation].fill)
  const fill = zoom < TERRITORY_BORDERS_ONLY_ZOOM

  return (
    <Group listening={false}>
      <Shape
        listening={false}
        perfectDrawEnabled={false}
        sceneFunc={(context: Konva.Context) => {
          const ctx = context._context
          const cell = view.cellSize
          const range = view.range
          if (fill) {
            for (const [ y, x_start, x_end, owner_index ] of territory.rows) {
              if (y < range.min_y || y > range.max_y || x_end < range.min_x || x_start > range.max_x) continue
              const from = Math.max(x_start, range.min_x)
              const to = Math.min(x_end, range.max_x)
              const { px, py } = worldToStage({ x: from, y }, view)
              ctx.fillStyle = hexToRgba(colors[owner_index] ?? '#ffffff', TERRITORY_FILL_ALPHA)
              ctx.fillRect(px - cell / 2, py - cell / 2, (to - from + 1) * cell, cell)
            }
          }
          // Each border sits inside its own cell: two owners side by side both show their colour.
          const inset = TERRITORY_BORDER_WIDTH / 2
          ctx.lineWidth = TERRITORY_BORDER_WIDTH
          for (let index = 0; index < colors.length; index++) {
            ctx.beginPath()
            for (const border of borders) {
              if (border.owner_index !== index) continue
              if (border.x < range.min_x || border.x > range.max_x || border.y < range.min_y || border.y > range.max_y) continue
              const { px, py } = worldToStage(border, view)
              const left = px - cell / 2 + inset
              const right = px + cell / 2 - inset
              const top = py - cell / 2 + inset
              const bottom = py + cell / 2 - inset
              if (border.side === 'north') {
                ctx.moveTo(left, top)
                ctx.lineTo(right, top)
              } else if (border.side === 'south') {
                ctx.moveTo(left, bottom)
                ctx.lineTo(right, bottom)
              } else if (border.side === 'west') {
                ctx.moveTo(left, top)
                ctx.lineTo(left, bottom)
              } else {
                ctx.moveTo(right, top)
                ctx.lineTo(right, bottom)
              }
            }
            ctx.strokeStyle = colors[index]
            ctx.stroke()
          }
        }}
      />
    </Group>
  )
}
