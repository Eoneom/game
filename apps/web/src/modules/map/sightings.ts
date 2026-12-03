import type { Coordinates, WorldSightingStretch } from '@eoneom/api-client'

/**
 * Where a sighted movement stands on one of its visible stretches (slice 064 §7): linear between `enter_at` and
 * `exit_at` along the stretch's cells, in world units. `null` before it enters or after it leaves: nothing outside a
 * stretch is ever shown.
 */
export const stretchPosition = (stretch: WorldSightingStretch, now: number): Coordinates | null => {
  const { points, enter_at, exit_at } = stretch
  if (points.length === 0 || now < enter_at || now > exit_at) return null
  if (points.length === 1 || exit_at <= enter_at) return { x: points[0][0], y: points[0][1] }
  const progress = ((now - enter_at) / (exit_at - enter_at)) * (points.length - 1)
  const index = Math.min(points.length - 2, Math.floor(progress))
  const t = progress - index
  const [ x1, y1 ] = points[index]
  const [ x2, y2 ] = points[index + 1]
  return { x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t }
}

/** The stretches still worth drawing: current or ahead (the server already cut them to the lookahead). */
export const liveStretches = (stretches: WorldSightingStretch[], now: number): WorldSightingStretch[] =>
  stretches.filter(stretch => stretch.exit_at >= now)
