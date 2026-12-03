import { describe, expect, it } from 'vitest'
import { MovementAction, MovementKind } from '@eoneom/api-client'

import { MovementItem } from '#types'
import { hitTest } from '#map/geometry'
import { MapArrow, toMapArrows } from '#map/movements'
import { movementTokens, pathAhead, pointAlongPath, routePoints, tokenTargets } from '#map/token'
import { mapWindow, worldToStage } from '#map/viewport'

const own = (overrides: Partial<MovementItem> = {}): MovementItem => ({
  id: 'm1',
  action: MovementAction.ATTACK,
  kind: MovementKind.OUTGOING,
  origin: { x: 10, y: 10 },
  destination: { x: 20, y: 10 },
  departure_at: 1_000,
  arrive_at: 11_000,
  battle_id: null,
  route_id: null,
  resources: { plastic: 0, mushroom: 0, plasma: 0, water: 0 },
  troops: [],
  site: null,
  site_event: null,
  leg_departure_at: overrides.departure_at ?? 1_000,
  leg_start_index: 0,
  paused_until: null,
  target_movement_id: null,
  controls: { can_halt: false, can_redirect: false, reason: null },
  ...overrides,
})

const arrowOf = (overrides: Partial<MovementItem> = {}): MapArrow => toMapArrows({ own: [ own(overrides) ], incoming: [] }).arrows[0]

describe('movement tokens along the path (slice 057)', () => {
  it('interpolates the position by distance along the turn points', () => {
    // An L-shaped route: 10 cells east, then 10 cells north.
    const points: [number, number][] = [ [ 0, 0 ], [ 10, 0 ], [ 10, 10 ] ]
    expect(pointAlongPath(points, 0)).toEqual({ point: { x: 0, y: 0 }, segment: 0 })
    expect(pointAlongPath(points, 0.25).point).toEqual({ x: 5, y: 0 })
    expect(pointAlongPath(points, 0.5).point).toEqual({ x: 10, y: 0 })
    expect(pointAlongPath(points, 0.75)).toEqual({ point: { x: 10, y: 5 }, segment: 1 })
    expect(pointAlongPath(points, 1).point).toEqual({ x: 10, y: 10 })
    expect(pointAlongPath(points, 3).point).toEqual({ x: 10, y: 10 })
  })

  it('keeps only the path ahead of the token', () => {
    const points: [number, number][] = [ [ 0, 0 ], [ 10, 0 ], [ 10, 10 ] ]
    expect(pathAhead(points, 0.25)).toEqual([ { x: 5, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 } ])
    expect(pathAhead(points, 0.75)).toEqual([ { x: 10, y: 5 }, { x: 10, y: 10 } ])
  })

  it('falls back to the straight segment without a stored path', () => {
    expect(routePoints(arrowOf())).toEqual([ [ 10, 10 ], [ 20, 10 ] ])
    expect(routePoints(arrowOf({ path: [ [ 10, 10 ], [ 15, 14 ], [ 20, 10 ] ] }))).toEqual([ [ 10, 10 ], [ 15, 14 ], [ 20, 10 ] ])
  })

  it('places the token at its real speed and draws its remaining route on the stage', () => {
    const stage = { width: 1480, height: 860 }
    const view = mapWindow({ center: { x: 15, y: 12 }, zoom: 3, stage })
    const arrow = arrowOf({ path: [ [ 10, 10 ], [ 15, 10 ], [ 15, 15 ], [ 20, 10 ] ] })
    const [ token ] = movementTokens({ arrows: [ arrow ], view, stage, now: 1_000 + 10_000 * 0.25 })
    // 25 % of a 5 + 5 + 7.07 route = 4.27 cells along the first leg.
    const expected = worldToStage({ x: 10 + 0.25 * (10 + Math.SQRT2 * 5), y: 10 }, view)
    expect(token.position.x).toBeCloseTo(expected.px)
    expect(token.position.y).toBeCloseTo(expected.py)
    expect(token.ahead).toHaveLength(4)
  })

  it('keeps a token in battle or on site on its destination, without a path ahead', () => {
    const stage = { width: 700, height: 700 }
    const view = mapWindow({ center: { x: 15, y: 10 }, zoom: 3, stage })
    const [ token ] = movementTokens({ arrows: [ arrowOf({ battle_id: 'b1' }) ], view, stage, now: 2_000 })
    const destination = worldToStage({ x: 20, y: 10 }, view)
    expect(token.position.x).toBeCloseTo(destination.px)
    expect(token.ahead).toEqual([])
  })

  it('draws only the tokens whose remaining route crosses the window', () => {
    const stage = { width: 700, height: 700 }
    const view = mapWindow({ center: { x: 50, y: 50 }, zoom: 1, stage })
    const arrows = toMapArrows({
      own: [
        own({ id: 'crossing', origin: { x: 40, y: 50 }, destination: { x: 60, y: 50 } }),
        own({ id: 'away', origin: { x: 1, y: 1 }, destination: { x: 5, y: 5 } }),
      ],
      incoming: [],
    }).arrows
    expect(movementTokens({ arrows, view, stage, now: 0 }).map(token => token.id)).toEqual([ 'crossing' ])
  })

  it('selects a movement on its token or within 6 px of its path ahead, not behind it', () => {
    const tokens = [ { id: 'a', arrow: arrowOf(), position: { x: 100, y: 100 }, ahead: [ { x: 100, y: 100 }, { x: 300, y: 100 }, { x: 300, y: 300 } ] } ]
    const segments = tokenTargets(tokens)
    expect(hitTest({ point: { x: 104, y: 103 }, segments, markers: [] })).toEqual({ kind: 'movement', id: 'a' })
    expect(hitTest({ point: { x: 305, y: 200 }, segments, markers: [] })).toEqual({ kind: 'movement', id: 'a' })
    expect(hitTest({ point: { x: 50, y: 100 }, segments, markers: [] })).toEqual({ kind: 'cell' })
  })
})
