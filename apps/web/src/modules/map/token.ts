import { lerpPoint, movementProgress, Point, SegmentTarget } from '#map/geometry'
import { MapArrow } from '#map/movements'
import { MapWindow, worldToStage } from '#map/viewport'

/**
 * Movement tokens (slice 057 §8): a token travels along the stored path of its movement (slice 055) at its real
 * speed, interpolated from `departure_at` / `arrive_at`; only the path ahead is drawn.
 */

type PathPoint = [number, number]

/** Turn points from origin to destination: the stored path, else the straight segment (older rows). */
export const routePoints = (arrow: Pick<MapArrow, 'origin' | 'destination' | 'path'>): PathPoint[] =>
  arrow.path && arrow.path.length >= 2
    ? arrow.path
    : [ [ arrow.origin.x, arrow.origin.y ], [ arrow.destination.x, arrow.destination.y ] ]

const toPoint = ([ x, y ]: PathPoint): Point => ({ x, y })

/**
 * The point at share `t` ∈ [0, 1] of the polyline length (time is spread evenly over the distance), and the index of
 * the segment it lies on.
 */
export const pointAlongPath = (points: PathPoint[], t: number): { point: Point, segment: number } => {
  if (points.length === 0) return { point: { x: 0, y: 0 }, segment: 0 }
  if (points.length === 1) return { point: toPoint(points[0]), segment: 0 }
  const lengths = points.slice(1).map((point, index) => Math.hypot(point[0] - points[index][0], point[1] - points[index][1]))
  const total = lengths.reduce((sum, length) => sum + length, 0)
  const share = Math.max(0, Math.min(1, t))
  if (total === 0) return { point: toPoint(points[points.length - 1]), segment: points.length - 2 }
  let remaining = share * total
  for (let index = 0; index < lengths.length; index++) {
    if (remaining <= lengths[index] || index === lengths.length - 1) {
      const ratio = lengths[index] === 0 ? 1 : Math.min(1, remaining / lengths[index])
      return { point: lerpPoint(toPoint(points[index]), toPoint(points[index + 1]), ratio), segment: index }
    }
    remaining -= lengths[index]
  }
  return { point: toPoint(points[points.length - 1]), segment: lengths.length - 1 }
}

/** The route still ahead of a token at share `t`: its position, then the remaining turn points. */
export const pathAhead = (points: PathPoint[], t: number): Point[] => {
  const { point, segment } = pointAlongPath(points, t)
  const rest = points.slice(segment + 1).map(toPoint)
  // Arrived: the destination is the token itself.
  return rest.length === 1 && rest[0].x === point.x && rest[0].y === point.y ? [ point ] : [ point, ...rest ]
}

interface MovementToken {
  id: string
  arrow: MapArrow
  /** Stage pixels. */
  position: Point
  /** Stage polyline from the token to the destination (empty once arrived). */
  ahead: Point[]
}

/** Margin (px) under which a route off the stage is still drawn (its token may sit on the edge). */
const CULL_MARGIN_PX = 24

/** Tokens of the movements whose remaining route crosses the stage. */
export const movementTokens = ({
  arrows,
  view,
  stage,
  now,
}: {
  arrows: MapArrow[]
  view: MapWindow
  stage: { width: number, height: number }
  now: number
}): MovementToken[] => {
  const tokens: MovementToken[] = []
  for (const arrow of arrows) {
    const progress = arrow.inBattle || arrow.onSite
      ? 1
      : movementProgress({ now, departure_at: arrow.departure_at, arrive_at: arrow.arrive_at })
    const ahead = pathAhead(routePoints(arrow), progress).map(point => {
      const { px, py } = worldToStage(point, view)
      return { x: px, y: py }
    })
    const xs = ahead.map(point => point.x)
    const ys = ahead.map(point => point.y)
    if (Math.max(...xs) < -CULL_MARGIN_PX || Math.min(...xs) > stage.width + CULL_MARGIN_PX) continue
    if (Math.max(...ys) < -CULL_MARGIN_PX || Math.min(...ys) > stage.height + CULL_MARGIN_PX) continue
    tokens.push({ id: arrow.id, arrow, position: ahead[0], ahead: ahead.length > 1 ? ahead : [] })
  }
  return tokens
}

/** Hit targets of the tokens: the token itself, then each segment of the path ahead. */
export const tokenTargets = (tokens: MovementToken[]): SegmentTarget[] => tokens.flatMap(token => {
  if (token.ahead.length < 2) return [ { id: token.id, from: token.position, to: token.position, dot: token.position } ]
  return token.ahead.slice(1).map((point, index) => ({
    id: token.id,
    from: token.ahead[index],
    to: point,
    dot: index === 0 ? token.position : null,
  }))
})
