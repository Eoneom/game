import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

import { MapMinimap } from '#map/minimap'
import { mapWindow } from '#map/viewport'
import { RAIN_COLOR, STORM_COLOR, TRACK_COLOR } from '#map/layers/events'
import { worldEventView } from '#world-event/fixtures'

afterEach(cleanup)

describe('MapMinimap (slice 044)', () => {
  const view = mapWindow({ center: { x: 20, y: 80 }, zoom: 3, stage: { width: 1480, height: 860 } })

  const renderMinimap = (onRecenter = vi.fn()) => {
    render(
      <MapMinimap view={view} grid={undefined} vision={undefined} own={[]} allied={[]} threatened={[]} onRecenter={onRecenter} />
    )
    return onRecenter
  }

  it('frames the visible window at half a pixel per cell on the 400 × 400 continent, north up', () => {
    renderMinimap()
    const frame = screen.getByTestId('minimap-viewport')
    expect(parseFloat(frame.style.left)).toBeCloseTo((view.left - 0.5) * 0.5)
    expect(parseFloat(frame.style.top)).toBeCloseTo((400.5 - view.top) * 0.5)
    expect(parseFloat(frame.style.width)).toBeCloseTo(view.widthCells * 0.5)
    expect(parseFloat(frame.style.height)).toBeCloseTo(15 * 0.5)
  })

  it('recentres the map where it is clicked', () => {
    const onRecenter = renderMinimap()
    const surface = screen.getByRole('img', { name: /Minicarte/ })
    surface.getBoundingClientRect = () => ({ left: 10, top: 20, width: 200, height: 200, right: 210, bottom: 220, x: 10, y: 20, toJSON: () => ({}) })

    fireEvent.pointerDown(surface, { clientX: 10 + 120, clientY: 20 + 40, pointerId: 1 })

    expect(onRecenter).toHaveBeenCalledWith({ x: 240.5, y: 320.5 })
  })

  it('can be hidden and shown again', () => {
    renderMinimap()
    fireEvent.click(screen.getByRole('button', { name: 'Masquer la minicarte' }))
    expect(screen.queryByTestId('minimap-viewport')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Afficher la minicarte' }))
    expect(screen.getByTestId('minimap-viewport')).toBeInTheDocument()
  })
})

describe('MapMinimap drifting clouds (slice 071)', () => {
  const view = mapWindow({ center: { x: 20, y: 80 }, zoom: 3, stage: { width: 1480, height: 860 } })

  it('strokes the outline where the cloud stands now and its remaining track as a thin line', () => {
    const strokes: { style: string, width: number, points: number }[] = []
    let style = ''
    let width = 0
    let points = 0
    const context = new Proxy({} as Record<string, unknown>, {
      get: (target, property) => {
        if (property === 'strokeStyle') return style
        if (property === 'lineWidth') return width
        if (property === 'beginPath') return () => { points = 0 }
        if (property === 'moveTo' || property === 'lineTo') return () => { points += 1 }
        if (property === 'stroke') return () => { strokes.push({ style, width, points }) }
        return target[property as string] ?? (() => undefined)
      },
      set: (target, property, value) => {
        if (property === 'strokeStyle') style = value
        else if (property === 'lineWidth') width = value
        else target[property as string] = value
        return true
      },
    })
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never)
    const now = Date.now()
    const storm = worldEventView({
      starts_at: now - 3_600_000,
      ends_at: now + 5 * 3_600_000,
      region: { center: { x: 100, y: 100 }, radius: 13, drift: { heading: 90, cells_per_hour: 5 }, current_center: { x: 105, y: 100 } },
    })
    const rain = { ...storm, id: 'rain', code: 'fertile_rain' as const }
    render(<MapMinimap view={view} grid={undefined} vision={undefined} own={[]} allied={[]} threatened={[]} eventRegions={[ storm, rain ]} onRecenter={vi.fn()} />)
    expect(strokes).toContainEqual({ style: STORM_COLOR, width: 2, points: 48 })
    expect(strokes).toContainEqual({ style: TRACK_COLOR, width: 1, points: 17 })
    // Slice 076: each event in its own colour.
    expect(strokes).toContainEqual({ style: RAIN_COLOR, width: 2, points: 48 })
    spy.mockRestore()
  })
})
