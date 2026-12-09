import React, { useEffect, useRef, useState } from 'react'
import type Konva from 'konva'
import { Layer, Shape } from 'react-konva'
import type { Coordinates, WorldEventClearingView, WorldEventView } from '@eoneom/api-client'
import { trackOf } from '@server-core/world-event/drift'
import { regionOutline } from '@server-core/world-event/region-shape'

import { useNow } from '#hook/now'
import { MapWindow, worldToStage } from '#map/viewport'
import { eventRegion, eventShapeAt, isDriftingEvent } from '#world-event/drift'

/** Storm hatch and border (danger), mist flat grey (slice 053 « Map »); the track of a drifting cloud (slice 071). */
export const STORM_COLOR = '#ff6a55'
export const MIST_COLOR = '#b9b4ab'
export const EVENT_POINT_COLOR = '#7dcea0'
export const TRACK_COLOR = '#e8d9b0'
/** The Embellies (slice 076): rain streaks, a warm clear-sky veil, wind streamlines; the Trouée ring. */
export const RAIN_COLOR = '#7fb3e0'
export const CLEAR_SKY_COLOR = '#f2d17a'
export const WIND_COLOR = '#d8e8dc'
export const CLEARING_COLOR = '#e8c547'

const EVENT_COLORS: Record<string, string> = {
  radioactive_storm: STORM_COLOR,
  mist: MIST_COLOR,
  fertile_rain: RAIN_COLOR,
  clear_sky: CLEAR_SKY_COLOR,
  tailwind: WIND_COLOR,
}

/** The outline colour of an environmental event (map, minimap). */
export const eventColor = (code: string): string => EVENT_COLORS[code] ?? MIST_COLOR

/** A drifting cloud moves a few pixels a minute at normal zoom: its position is recomputed every 5 s (slice 071 §6). */
export const EVENT_POSITION_REFRESH_MS = 5_000
/** The texture drift redraws this layer at most 4 times a second. */
export const EVENT_TEXTURE_FRAME_MS = 250
/** Hatch slide speed along the heading, in stage pixels per second. */
const HATCH_SLIDE_PX_PER_S = 3
const HATCH_SPACING_PX = 10
const HOUR_MS = 60 * 60 * 1000

interface Props {
  view: MapWindow
  events: WorldEventView[]
}

type Ctx = CanvasRenderingContext2D

type StagePoint = { px: number, py: number }

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** What the layer draws for one region at `now` (stage pixels), kept pure for the tests. */
interface RegionScene {
  /** The organic outline where the cloud stands at `now` (slice 053; moving since slice 071). */
  outline: StagePoint[]
  /** Dashed while announced: the cloud is « en formation » at its start centre. */
  dashed: boolean
  /** The centre's path ahead, from the current centre (the start centre while announced) to the end; empty when static. */
  track: StagePoint[]
  /** A tick on the track every game hour of travel. */
  ticks: StagePoint[]
  /** The heading as a stage unit vector (y down), `null` when static: the hatch slides along it. */
  heading: StagePoint | null
}

export const regionScene = (event: WorldEventView, view: MapWindow, now: number): RegionScene | null => {
  const region = eventRegion(event)
  const shape = eventShapeAt(event, now)
  if (!region || !shape) return null
  const toStage = (point: Coordinates) => worldToStage(point, view)
  const outline = regionOutline(shape).map(toStage)
  const drifting = isDriftingEvent(event) && event.status !== 'finished' && event.status !== 'cancelled'
  if (!drifting || !region.drift) return { outline, dashed: event.status === 'announced', track: [], ticks: [], heading: null }
  const from = Math.max(now, event.starts_at)
  const track = trackOf(region, event.starts_at, event.ends_at, 48, from).map(toStage)
  const ticks: StagePoint[] = []
  for (let at = event.starts_at + HOUR_MS; at < event.ends_at; at += HOUR_MS) {
    if (at > from) ticks.push(toStage(trackOf(region, event.starts_at, at, 1, at)[0]))
  }
  const radians = (region.drift.heading * Math.PI) / 180
  return {
    outline,
    dashed: event.status === 'announced',
    track,
    ticks,
    heading: { px: Math.sin(radians), py: -Math.cos(radians) },
  }
}

/** The hatch offset along the heading at `at` (pixels, within one spacing); 0 when static or under reduced motion. */
export const hatchOffset = (scene: Pick<RegionScene, 'heading'>, at: number, reduced: boolean): number =>
  !scene.heading || reduced ? 0 : ((at / 1000) * HATCH_SLIDE_PX_PER_S) % HATCH_SPACING_PX

const tracePath = (ctx: Ctx, points: StagePoint[]) => {
  ctx.beginPath()
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.px, point.py)
    else ctx.lineTo(point.px, point.py)
  })
  ctx.closePath()
}

const strokeOutline = (ctx: Ctx, points: StagePoint[], color: string, dashed: boolean, alpha: number) => {
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  if (dashed) ctx.setLineDash([ 6, 5 ])
  tracePath(ctx, points)
  ctx.stroke()
  ctx.restore()
}

const drawStorm = (ctx: Ctx, scene: RegionScene, offset: number) => {
  const points = scene.outline
  const xs = points.map(point => point.px)
  const ys = points.map(point => point.py)
  const left = Math.min(...xs)
  const top = Math.min(...ys)
  const size = Math.max(Math.max(...xs) - left, Math.max(...ys) - top)
  const shift = scene.heading ? { px: scene.heading.px * offset, py: scene.heading.py * offset } : { px: 0, py: 0 }
  ctx.save()
  tracePath(ctx, points)
  ctx.clip()
  ctx.globalAlpha = scene.dashed ? 0.15 : 0.25
  ctx.strokeStyle = STORM_COLOR
  ctx.lineWidth = 2
  ctx.beginPath()
  for (let line = -size - HATCH_SPACING_PX; line < size + HATCH_SPACING_PX; line += HATCH_SPACING_PX) {
    ctx.moveTo(left + line + shift.px, top + size + shift.py)
    ctx.lineTo(left + line + size + shift.px, top + shift.py)
  }
  ctx.stroke()
  ctx.restore()
  strokeOutline(ctx, points, STORM_COLOR, scene.dashed, 0.8)
}

/** Mist: a flat grey veil with a soft, feathered edge, like a bank of fog; a denser inner veil sways along the heading. */
const drawMist = (ctx: Ctx, scene: RegionScene, cellSize: number, phase: number) => {
  const points = scene.outline
  ctx.save()
  ctx.globalAlpha = scene.dashed ? 0.2 : 0.35
  ctx.fillStyle = MIST_COLOR
  ctx.shadowColor = MIST_COLOR
  ctx.shadowBlur = Math.max(6, cellSize * 1.5)
  tracePath(ctx, points)
  ctx.fill()
  ctx.restore()
  if (scene.heading) {
    const cx = points.reduce((sum, point) => sum + point.px, 0) / points.length
    const cy = points.reduce((sum, point) => sum + point.py, 0) / points.length
    const sway = Math.sin(phase) * cellSize * 0.8
    const inner = points.map(point => ({
      px: cx + (point.px - cx) * 0.55 + scene.heading!.px * sway,
      py: cy + (point.py - cy) * 0.55 + scene.heading!.py * sway,
    }))
    ctx.save()
    ctx.globalAlpha = 0.15
    ctx.fillStyle = MIST_COLOR
    ctx.shadowColor = MIST_COLOR
    ctx.shadowBlur = Math.max(6, cellSize * 2)
    tracePath(ctx, inner)
    ctx.fill()
    ctx.restore()
  }
  if (scene.dashed) strokeOutline(ctx, points, MIST_COLOR, true, 0.7)
}

/** The track ahead: a dashed line, an arrowhead at its end and a tick every game hour. */
const drawTrack = (ctx: Ctx, scene: RegionScene) => {
  const track = scene.track
  if (track.length < 2) return
  ctx.save()
  ctx.strokeStyle = TRACK_COLOR
  ctx.fillStyle = TRACK_COLOR
  ctx.globalAlpha = 0.75
  ctx.lineWidth = 1.5
  ctx.setLineDash([ 5, 6 ])
  ctx.beginPath()
  track.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.px, point.py)
    else ctx.lineTo(point.px, point.py)
  })
  ctx.stroke()
  ctx.setLineDash([])
  for (const tick of scene.ticks) {
    ctx.beginPath()
    ctx.arc(tick.px, tick.py, 2, 0, Math.PI * 2)
    ctx.fill()
  }
  const end = track[track.length - 1]
  const before = track[track.length - 2]
  const angle = Math.atan2(end.py - before.py, end.px - before.px)
  const size = 8
  ctx.beginPath()
  ctx.moveTo(end.px, end.py)
  ctx.lineTo(end.px - size * Math.cos(angle - 0.45), end.py - size * Math.sin(angle - 0.45))
  ctx.lineTo(end.px - size * Math.cos(angle + 0.45), end.py - size * Math.sin(angle + 0.45))
  ctx.closePath()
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

/** Rain: short slanted streaks clipped to the cloud, sliding along the heading like the storm hatch (slice 076). */
const drawRain = (ctx: Ctx, scene: RegionScene, offset: number) => {
  const points = scene.outline
  const xs = points.map(point => point.px)
  const ys = points.map(point => point.py)
  const left = Math.min(...xs)
  const top = Math.min(...ys)
  const width = Math.max(...xs) - left
  const height = Math.max(...ys) - top
  const shift = scene.heading ? { px: scene.heading.px * offset, py: scene.heading.py * offset } : { px: 0, py: 0 }
  ctx.save()
  tracePath(ctx, points)
  ctx.clip()
  ctx.globalAlpha = scene.dashed ? 0.2 : 0.35
  ctx.strokeStyle = RAIN_COLOR
  ctx.lineWidth = 1.5
  ctx.beginPath()
  for (let row = -HATCH_SPACING_PX, index = 0; row < height + HATCH_SPACING_PX; row += HATCH_SPACING_PX, index += 1) {
    const stagger = index % 2 === 0 ? 0 : HATCH_SPACING_PX / 2
    for (let column = -HATCH_SPACING_PX; column < width + HATCH_SPACING_PX; column += HATCH_SPACING_PX) {
      const x = left + column + stagger + shift.px
      const y = top + row + shift.py
      ctx.moveTo(x, y)
      ctx.lineTo(x - 3, y + 6)
    }
  }
  ctx.stroke()
  ctx.restore()
  strokeOutline(ctx, points, RAIN_COLOR, scene.dashed, 0.8)
}

/** Clear sky: a warm feathered veil with a dotted border (slice 076). */
const drawClearSky = (ctx: Ctx, scene: RegionScene, cellSize: number) => {
  const points = scene.outline
  ctx.save()
  ctx.globalAlpha = scene.dashed ? 0.12 : 0.18
  ctx.fillStyle = CLEAR_SKY_COLOR
  ctx.shadowColor = CLEAR_SKY_COLOR
  ctx.shadowBlur = Math.max(6, cellSize * 1.5)
  tracePath(ctx, points)
  ctx.fill()
  ctx.restore()
  ctx.save()
  ctx.globalAlpha = 0.7
  ctx.strokeStyle = CLEAR_SKY_COLOR
  ctx.lineWidth = 1.5
  ctx.setLineDash(scene.dashed ? [ 6, 5 ] : [ 2, 4 ])
  tracePath(ctx, points)
  ctx.stroke()
  ctx.restore()
}

/** Wind: three wavy streamlines across the cloud along the heading, sliding with it (slice 076). */
const drawWind = (ctx: Ctx, scene: RegionScene, cellSize: number, offset: number) => {
  const points = scene.outline
  const cx = points.reduce((sum, point) => sum + point.px, 0) / points.length
  const cy = points.reduce((sum, point) => sum + point.py, 0) / points.length
  const reach = Math.max(...points.map(point => Math.hypot(point.px - cx, point.py - cy)))
  const along = scene.heading ?? { px: 1, py: 0 }
  const across = { px: -along.py, py: along.px }
  const amplitude = Math.max(2, cellSize * 0.4)
  ctx.save()
  tracePath(ctx, points)
  ctx.clip()
  ctx.globalAlpha = scene.dashed ? 0.25 : 0.4
  ctx.strokeStyle = WIND_COLOR
  ctx.lineWidth = 1.5
  for (const lane of [ -0.45, 0, 0.45 ]) {
    ctx.beginPath()
    for (let step = 0; step <= 24; step += 1) {
      const t = -reach + (2 * reach * step) / 24
      const wave = Math.sin((t - offset * 2) / Math.max(4, cellSize)) * amplitude
      const x = cx + along.px * t + across.px * (lane * reach + wave)
      const y = cy + along.py * t + across.py * (lane * reach + wave)
      if (step === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  ctx.restore()
  strokeOutline(ctx, points, WIND_COLOR, scene.dashed, 0.6)
}

/** The open Trouées of an event at `now` (slice 076). */
const openClearings = (event: WorldEventView, now: number): WorldEventClearingView[] =>
  (event.clearings ?? []).filter(clearing => clearing.starts_at <= now && now < clearing.ends_at)

/**
 * The outline of a Trouée's Manhattan disc of cells (slice 076): a closed staircase around every cell within its
 * radius (cell centres are whole numbers, a cell spans ±0.5), in stage pixels.
 */
export const clearingOutline = (clearing: Pick<WorldEventClearingView, 'center' | 'radius'>, view: MapWindow): StagePoint[] => {
  const { center, radius } = clearing
  const world: Coordinates[] = []
  for (let dy = radius; dy >= -radius; dy -= 1) {
    const x = center.x + radius - Math.abs(dy) + 0.5
    world.push({ x, y: center.y + dy + 0.5 }, { x, y: center.y + dy - 0.5 })
  }
  for (let dy = -radius; dy <= radius; dy += 1) {
    const x = center.x - radius + Math.abs(dy) - 0.5
    world.push({ x, y: center.y + dy - 0.5 }, { x, y: center.y + dy + 0.5 })
  }
  return world.map(point => worldToStage(point, view))
}

/**
 * Cuts the Trouées out of the cloud that `draw` paints (slice 076): an even-odd clip of the stage minus each disc, so
 * the cut-out removes only this cloud and nothing drawn under it; then rings each disc with a dashed line.
 */
const withClearings = (ctx: Ctx, discs: StagePoint[][], view: MapWindow, draw: () => void) => {
  if (discs.length === 0) {
    draw()
    return
  }
  const margin = view.cellSize * 8
  ctx.save()
  ctx.beginPath()
  ctx.rect(-margin, -margin, view.columns * view.cellSize + 2 * margin, view.rows * view.cellSize + 2 * margin)
  for (const disc of discs) {
    disc.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.px, point.py)
      else ctx.lineTo(point.px, point.py)
    })
    ctx.closePath()
  }
  ctx.clip('evenodd')
  draw()
  ctx.restore()
  for (const disc of discs) {
    ctx.save()
    ctx.globalAlpha = 0.9
    ctx.strokeStyle = CLEARING_COLOR
    ctx.lineWidth = 2
    ctx.setLineDash([ 4, 3 ])
    tracePath(ctx, disc)
    ctx.stroke()
    ctx.restore()
  }
}

/**
 * Redraws the layer at most 4 times a second while a drifting cloud is shown, for the texture drift only (slice 071
 * §6): paused while the tab is hidden, off under `prefers-reduced-motion`. Returns whether motion is reduced.
 */
const useTextureClock = (layerRef: React.RefObject<Konva.Layer | null>, animated: boolean): boolean => {
  const [ reduced ] = useState(prefersReducedMotion)
  useEffect(() => {
    if (!animated || reduced) return
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      layerRef.current?.batchDraw()
    }, EVENT_TEXTURE_FRAME_MS)
    return () => clearInterval(timer)
  }, [ animated, reduced, layerRef ])
  return reduced
}

/**
 * « Événements » layer (slices 053, 071, 076: Embellie textures, Trouées cut out), its own Konva layer so the texture drift redraws nothing else: environmental
 * regions where they stand now (recomputed every 5 s), the track ahead of a drifting cloud, then the event points.
 */
export const EventsLayer: React.FC<Props> = ({ view, events }) => {
  const layerRef = useRef<Konva.Layer>(null)
  const now = useNow(EVENT_POSITION_REFRESH_MS)
  const regions = events.filter(event => event.region)
  const points = events.filter(event => event.point && !event.region)
  const animated = regions.some(event => event.status === 'active' && isDriftingEvent(event))
  const reduced = useTextureClock(layerRef, animated)
  return (
    <Layer ref={layerRef} listening={false}>
      {regions.map(event => (
        <Shape
          key={event.id}
          listening={false}
          perfectDrawEnabled={false}
          sceneFunc={(context: Konva.Context) => {
            const ctx = context._context as Ctx
            const scene = regionScene(event, view, now)
            if (!scene) return
            const at = Date.now()
            const moving = event.status === 'active' ? scene : { ...scene, heading: null }
            // Only a moving cloud drifts its texture; an announced one waits at its start centre.
            const offset = hatchOffset(moving, at, reduced)
            const discs = openClearings(event, now).map(clearing => clearingOutline(clearing, view))
            withClearings(ctx, discs, view, () => {
              if (event.code === 'radioactive_storm') drawStorm(ctx, moving, offset)
              else if (event.code === 'fertile_rain') drawRain(ctx, moving, offset)
              else if (event.code === 'clear_sky') drawClearSky(ctx, moving, view.cellSize)
              else if (event.code === 'tailwind') drawWind(ctx, moving, view.cellSize, offset)
              else drawMist(ctx, moving, view.cellSize, reduced ? 0 : at / 2000)
            })
            drawTrack(ctx, scene)
          }}
        />
      ))}
      {points.map(event => (
        <Shape
          key={event.id}
          listening={false}
          sceneFunc={(context: Konva.Context) => {
            const ctx = context._context as Ctx
            const { px, py } = worldToStage(event.point!, view)
            drawPoint(ctx, event.code, px, py, Math.max(10, view.cellSize * 0.7))
          }}
        />
      ))}
    </Layer>
  )
}
