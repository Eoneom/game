import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { regionAt } from '@server-core/world-event/drift'

import { EVENT_TEXTURE_FRAME_MS, EventsLayer, hatchOffset, regionScene } from '#map/layers/events'
import { mapWindow, worldToStage } from '#map/viewport'
import { worldEventView } from '#world-event/fixtures'

const konva = vi.hoisted(() => ({ batchDraw: vi.fn() }))

vi.mock('react-konva', async () => {
  const { forwardRef, useImperativeHandle } = await import('react')
  return {
    Layer: forwardRef<unknown, { children: React.ReactNode }>(({ children }, ref) => {
      useImperativeHandle(ref, () => ({ batchDraw: konva.batchDraw }))
      return <div data-testid="layer">{children}</div>
    }),
    Shape: () => <div data-testid="shape" />,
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
})
