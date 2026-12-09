import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { regionAt } from '@server-core/world-event/drift'
import type { WorldEventCode } from '@server-core/world-event/constant/code'

import { EVENT_TEXTURE_FRAME_MS, EventsLayer, clearingOutline, hatchOffset, regionScene } from '#map/layers/events'
import { mapWindow, worldToStage } from '#map/viewport'
import { worldEventView } from '#world-event/fixtures'
import { recordingContext } from '../../../test-utils/canvas'

const konva = vi.hoisted(() => ({ batchDraw: vi.fn(), shapes: [] as { sceneFunc: (context: unknown) => void }[] }))

vi.mock('react-konva', async () => {
  const { forwardRef, useImperativeHandle } = await import('react')
  return {
    Layer: forwardRef<unknown, { children: React.ReactNode }>(({ children }, ref) => {
      useImperativeHandle(ref, () => ({ batchDraw: konva.batchDraw }))
      return <div data-testid="layer">{children}</div>
    }),
    Shape: (props: { sceneFunc: (context: unknown) => void }) => {
      konva.shapes.push(props)
      return <div data-testid="shape" />
    },
  }
})

const HOUR = 3_600_000
const NOW = Date.UTC(2026, 11, 3, 12, 0)
const view = mapWindow({ center: { x: 100, y: 100 }, zoom: 3, stage: { width: 1480, height: 860 } })

/** Eastwards from (90, 100) at 4 cells per hour, from `starts_at` for 6 h. */
const drifting = (status: 'announced' | 'active', starts_at: number) => worldEventView({
  status,
  starts_at,
  ends_at: starts_at + 6 * HOUR,
  region: { center: { x: 90, y: 100 }, radius: 6, drift: { heading: 90, cells_per_hour: 4 }, current_center: { x: 90, y: 100 } },
})

const centroid = (points: { px: number, py: number }[]) => ({
  px: points.reduce((sum, point) => sum + point.px, 0) / points.length,
  py: points.reduce((sum, point) => sum + point.py, 0) / points.length,
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  konva.batchDraw.mockClear()
  konva.shapes.length = 0
})

/** Draws every shape of the layer once, each with its own recording context. */
const drawAll = () => konva.shapes.map(shape => {
  const recorded = recordingContext()
  shape.sceneFunc(recorded.context)
  return recorded
})

describe('events layer (slice 071)', () => {
  it('draws a drifting region where it stands now, with the track ahead', () => {
    const event = drifting('active', NOW - 2 * HOUR)
    const scene = regionScene(event, view, NOW)!
    // Two hours at 4 cells per hour: the outline sits around (98, 100), not (90, 100).
    const shape = regionAt({ center: { x: 90, y: 100 }, radius: 6, drift: event.region!.drift }, event.starts_at, NOW)
    expect(shape.center.x).toBeCloseTo(98, 0)
    const middle = centroid(scene.outline)
    const expected = worldToStage(shape.center, view)
    expect(Math.abs(middle.px - expected.px)).toBeLessThan(view.cellSize * 3)
    expect(Math.abs(middle.py - expected.py)).toBeLessThan(view.cellSize * 3)
    // The track runs from the current centre to the end (x 114), a tick per remaining whole hour.
    expect(scene.track[0].px).toBeCloseTo(worldToStage(shape.center, view).px, 0)
    expect(scene.track[scene.track.length - 1].px).toBeCloseTo(worldToStage({ x: 114, y: 100 }, view).px, -1)
    expect(scene.ticks).toHaveLength(3)
    expect(scene.dashed).toBe(false)
    expect(scene.heading?.px).toBeCloseTo(1)
  })

  it('shows an announced cloud dashed at its start centre with the whole track', () => {
    const scene = regionScene(drifting('announced', NOW + HOUR), view, NOW)!
    expect(scene.dashed).toBe(true)
    expect(scene.track[0].px).toBeCloseTo(worldToStage({ x: 90, y: 100 }, view).px)
    expect(scene.ticks).toHaveLength(5)
    // A static region has no track.
    const still = regionScene(worldEventView(), view, NOW)!
    expect(still.track).toEqual([])
    expect(still.heading).toBeNull()
  })

  it('slides the texture along the heading, never under reduced motion or when static', () => {
    const scene = regionScene(drifting('active', NOW - HOUR), view, NOW)!
    expect(hatchOffset(scene, 1_000, false)).toBeCloseTo(3)
    expect(hatchOffset(scene, 1_000, true)).toBe(0)
    expect(hatchOffset({ heading: null }, 1_000, false)).toBe(0)
  })

  it('redraws at most 4 times a second, paused while hidden and off under reduced motion', () => {
    vi.useFakeTimers()
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    const { unmount } = render(<EventsLayer view={view} events={[ drifting('active', Date.now() - HOUR) ]} />)
    act(() => {
      vi.advanceTimersByTime(EVENT_TEXTURE_FRAME_MS * 4)
    })
    expect(konva.batchDraw).toHaveBeenCalledTimes(4)
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    act(() => {
      vi.advanceTimersByTime(EVENT_TEXTURE_FRAME_MS * 4)
    })
    expect(konva.batchDraw).toHaveBeenCalledTimes(4)
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
    unmount()

    konva.batchDraw.mockClear()
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    render(<EventsLayer view={view} events={[ drifting('active', Date.now() - HOUR) ]} />)
    act(() => {
      vi.advanceTimersByTime(EVENT_TEXTURE_FRAME_MS * 8)
    })
    expect(konva.batchDraw).not.toHaveBeenCalled()
  })

  it('hatches a storm, slides the hatch of a moving one and draws its track with an arrowhead and hourly ticks', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    render(<EventsLayer view={view} events={[ drifting('active', Date.now() - HOUR) ]} />)

    const [ storm ] = drawAll()

    expect(storm.named('clip')).toHaveLength(1)
    // The outline is solid while the storm is active.
    expect(storm.named('stroke').some(call => Array.isArray(call.dash) && call.dash.length === 0)).toBe(true)
    // The track is dashed, a tick per remaining hour (4 of 5) and one arrowhead.
    expect(storm.named('stroke').some(call => JSON.stringify(call.dash) === '[5,6]')).toBe(true)
    expect(storm.named('arc')).toHaveLength(4)
  })

  it('dashes an announced storm and draws its whole track', () => {
    render(<EventsLayer view={view} events={[ drifting('announced', Date.now() + HOUR) ]} />)

    const [ storm ] = drawAll()

    expect(storm.named('stroke').some(call => JSON.stringify(call.dash) === '[6,5]')).toBe(true)
    expect(storm.named('arc')).toHaveLength(5)
  })

  it('veils a moving mist with an inner veil, and outlines an announced one dashed', () => {
    const mist = (status: 'announced' | 'active', starts_at: number) => ({ ...drifting(status, starts_at), id: `mist-${status}`, code: 'mist' as const })
    render(<EventsLayer view={view} events={[ mist('active', Date.now() - HOUR), mist('announced', Date.now() + HOUR) ]} />)

    const [ active, announced ] = drawAll()

    expect(active.named('clip')).toHaveLength(0)
    // The veil, the inner veil, then the arrowhead of the track.
    expect(active.named('fill').length).toBeGreaterThanOrEqual(3)
    expect(active.named('stroke').some(call => JSON.stringify(call.dash) === '[6,5]')).toBe(false)
    expect(announced.named('stroke').some(call => JSON.stringify(call.dash) === '[6,5]')).toBe(true)
  })

  it('draws a static region without a track', () => {
    render(<EventsLayer view={view} events={[ worldEventView({ region: { center: { x: 100, y: 100 }, radius: 6, drift: null, current_center: { x: 100, y: 100 } } }) ]} />)

    const [ storm ] = drawAll()

    expect(storm.named('clip')).toHaveLength(1)
    expect(storm.named('arc')).toHaveLength(0)
  })

  it('draws one icon per point event: a diamond for the caravan, a crate for the convoy, a pick otherwise', () => {
    const point = (id: string, code: WorldEventCode) => worldEventView({ id, kind: 'opportunity', code, region: null, point: { x: 100, y: 100 } })
    render(<EventsLayer view={view} events={[ point('a', 'merchant_caravan'), point('b', 'crashed_convoy'), point('c', 'relic_surfacing') ]} />)

    const [ caravan, convoy, relic ] = drawAll()

    expect(caravan.named('lineTo')).toHaveLength(3)
    expect(caravan.named('rect')).toHaveLength(0)
    expect(convoy.named('rect')).toHaveLength(1)
    expect(relic.named('lineTo')).toHaveLength(3)
    expect(relic.named('rect')).toHaveLength(0)
    for (const icon of [ caravan, convoy, relic ]) expect(icon.named('fill')).toHaveLength(1)
  })
})

describe('Embellies and Trouées (slice 076)', () => {
  const drawCode = (code: WorldEventCode, overrides: Parameters<typeof worldEventView>[0] = {}) => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    render(<EventsLayer view={view} events={[ { ...drifting('active', Date.now() - HOUR), id: code, code, ...overrides } ]} />)
    return drawAll()[0]
  }

  it('streaks the rain inside a clip with a solid border', () => {
    const rain = drawCode('fertile_rain')
    expect(rain.named('clip')).toHaveLength(1)
    expect(rain.named('lineTo').length).toBeGreaterThan(50)
    expect(rain.named('stroke').some(call => call.alpha === 0.35)).toBe(true)
  })

  it('veils the clear sky with a dotted border, without a clip', () => {
    const sky = drawCode('clear_sky')
    expect(sky.named('clip')).toHaveLength(0)
    expect(sky.named('fill').some(call => call.alpha === 0.18)).toBe(true)
    expect(sky.named('stroke').some(call => JSON.stringify(call.dash) === '[2,4]')).toBe(true)
  })

  it('draws three wind streamlines along the heading', () => {
    const wind = drawCode('tailwind')
    expect(wind.named('clip')).toHaveLength(1)
    expect(wind.named('stroke').filter(call => call.alpha === 0.4)).toHaveLength(3)
  })

  it('cuts an open Trouée out of its cloud with an even-odd clip and rings it dashed', () => {
    const now = Date.now()
    const storm = drawCode('radioactive_storm', {
      clearings: [
        { id: 'k', center: { x: 98, y: 100 }, radius: 2, starts_at: now - HOUR, ends_at: now + HOUR, player_name: 'Joueur', alliance_tag: null, mine: true },
        { id: 'old', center: { x: 98, y: 100 }, radius: 1, starts_at: now - 2 * HOUR, ends_at: now - HOUR, player_name: 'Joueur', alliance_tag: null, mine: true },
      ],
    })
    // The cut-out clip, then the storm's own clip inside it.
    expect(storm.named('clip')).toHaveLength(2)
    expect(storm.named('clip')[0].args).toEqual([ 'evenodd' ])
    // One ring only: the closed Trouée is not drawn.
    expect(storm.named('stroke').filter(call => JSON.stringify(call.dash) === '[4,3]')).toHaveLength(1)
  })

  it('outlines the Manhattan disc of cells as a staircase', () => {
    const disc = clearingOutline({ center: { x: 100, y: 100 }, radius: 1 }, view)
    // Rows y 101, 100, 99: 6 points down the right side, 6 up the left.
    expect(disc).toHaveLength(12)
    const xs = disc.map(point => point.px)
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(view.cellSize * 3)
    expect(disc[0]).toEqual(worldToStage({ x: 100.5, y: 101.5 }, view))
    expect(disc[2]).toEqual(worldToStage({ x: 101.5, y: 100.5 }, view))
  })
})
