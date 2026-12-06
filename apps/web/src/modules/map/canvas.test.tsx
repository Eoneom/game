import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

import { MapCanvas } from '#map/canvas'
import { mapWindow } from '#map/viewport'

vi.mock('react-konva', () => ({
  Stage: ({ children, width, height }: { children: React.ReactNode, width: number, height: number }) => (
    <div data-testid="stage" data-size={`${width}x${height}`}>{children}</div>
  ),
}))

/** The ResizeObserver callbacks, to report a new container size. */
const observers: ResizeObserverCallback[] = []
const disconnect = vi.fn()
const resizeTo = (width: number, height: number) => act(() => {
  observers.forEach(callback => callback([ { contentRect: { width, height } } as ResizeObserverEntry ], {} as ResizeObserver))
})

/** Zoom 3 on 700 × 700: cells of 700 / 15 px around (50, 50). */
const VIEW = mapWindow({ center: { x: 50, y: 50 }, zoom: 3, stage: { width: 700, height: 700 } })
const CELL = VIEW.cellSize

const renderCanvas = () => {
  const props = {
    onResize: vi.fn(),
    onPan: vi.fn(),
    onPanEnd: vi.fn(),
    onWheelZoom: vi.fn(),
    onPointerClick: vi.fn(),
    onPointerHover: vi.fn(),
    onKeyDown: vi.fn(),
  }
  const view = render(<MapCanvas view={VIEW} {...props}><span>Calques</span></MapCanvas>)
  return { ...props, map: screen.getByRole('application'), unmount: view.unmount }
}

beforeEach(() => {
  globalThis.ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) {
      observers.push(callback)
    }
    observe() {}
    unobserve() {}
    disconnect() {
      disconnect()
    }
  } as unknown as typeof ResizeObserver
})

afterEach(() => {
  cleanup()
  observers.length = 0
  disconnect.mockReset()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('map canvas (slice 044)', () => {
  it('draws the stage once the container has a size, and reports each new size once', () => {
    const { onResize, unmount } = renderCanvas()
    expect(screen.queryByTestId('stage')).toBeNull()

    resizeTo(700.6, 500.2)
    resizeTo(700.9, 500.7)
    observers.forEach(callback => callback([], {} as ResizeObserver))

    expect(screen.getByTestId('stage')).toHaveAttribute('data-size', '700x500')
    expect(screen.getByText('Calques')).toBeInTheDocument()
    expect(onResize.mock.calls).toEqual([ [ { width: 0, height: 0 } ], [ { width: 700, height: 500 } ] ])

    unmount()
    expect(disconnect).toHaveBeenCalled()
  })

  it('hovers while no button is pressed, and clears the hover when the pointer leaves', () => {
    const { map, onPointerHover } = renderCanvas()

    fireEvent.pointerMove(map, { clientX: 30, clientY: 40 })
    fireEvent.pointerLeave(map)

    expect(onPointerHover.mock.calls).toEqual([ [ { px: 30, py: 40 } ], [ null ] ])
  })

  it('treats a short press as a click, and ignores the other buttons', () => {
    const { map, onPointerClick, onPanEnd } = renderCanvas()

    fireEvent.pointerDown(map, { button: 2, clientX: 10, clientY: 10, pointerId: 1 })
    fireEvent.pointerUp(map, { button: 2, clientX: 10, clientY: 10, pointerId: 1 })
    expect(onPointerClick).not.toHaveBeenCalled()

    fireEvent.pointerDown(map, { button: 0, clientX: 10, clientY: 10, pointerId: 1 })
    fireEvent.pointerMove(map, { clientX: 12, clientY: 11 })
    fireEvent.pointerUp(map, { button: 0, clientX: 12, clientY: 11, pointerId: 1 })

    expect(onPointerClick).toHaveBeenCalledWith({ px: 12, py: 11 })
    expect(onPanEnd).not.toHaveBeenCalled()
  })

  it('drags the map once the pointer travels, one pan per animation frame, and ends on the release', () => {
    const frames: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => frames.push(callback))
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined)
    const { map, onPan, onPanEnd, onPointerHover, onPointerClick } = renderCanvas()

    fireEvent.pointerDown(map, { button: 0, clientX: 100, clientY: 100, pointerId: 7 })
    fireEvent.pointerMove(map, { clientX: 100 + CELL, clientY: 100 })
    fireEvent.pointerMove(map, { clientX: 100 + 2 * CELL, clientY: 100 })
    expect(map.className).toContain('cursor-grabbing')
    expect(onPointerHover).toHaveBeenCalledWith(null)
    expect(frames).toHaveLength(1)

    act(() => frames[0](0))
    // Dragging right by two cells moves the centre two cells west.
    expect(onPan).toHaveBeenCalledTimes(1)
    expect(onPan.mock.calls[0][0].x).toBeCloseTo(48)

    fireEvent.pointerMove(map, { clientX: 100 + 3 * CELL, clientY: 100 })
    fireEvent.pointerUp(map, { button: 0, clientX: 100 + 3 * CELL, clientY: 100 + CELL, pointerId: 7 })

    expect(cancel).toHaveBeenCalled()
    expect(onPanEnd.mock.calls[0][0].x).toBeCloseTo(47)
    expect(onPanEnd.mock.calls[0][0].y).toBeCloseTo(51)
    expect(onPointerClick).not.toHaveBeenCalled()
    expect(map.className).toContain('cursor-pointer')
  })

  it('forgets the press when the pointer is cancelled', () => {
    const { map, onPointerClick } = renderCanvas()

    fireEvent.pointerDown(map, { button: 0, clientX: 10, clientY: 10, pointerId: 1 })
    fireEvent.pointerCancel(map)
    fireEvent.pointerUp(map, { button: 0, clientX: 10, clientY: 10, pointerId: 1 })

    expect(onPointerClick).not.toHaveBeenCalled()
  })

  it('zooms one level per wheel notch, anchored on the pointer, throttling bursts', () => {
    vi.useFakeTimers()
    const { map, onWheelZoom } = renderCanvas()

    fireEvent.wheel(map, { deltaY: -120, clientX: 20, clientY: 30 })
    fireEvent.wheel(map, { deltaY: -120, clientX: 20, clientY: 30 })
    vi.advanceTimersByTime(200)
    fireEvent.wheel(map, { deltaY: 0 })
    fireEvent.wheel(map, { deltaY: 120, clientX: 5, clientY: 6 })

    expect(onWheelZoom.mock.calls).toEqual([ [ 1, { px: 20, py: 30 } ], [ -1, { px: 5, py: 6 } ] ])
  })

  it('hands the keys to the page', () => {
    const { map, onKeyDown } = renderCanvas()

    fireEvent.keyDown(map, { key: 'ArrowUp' })

    expect(onKeyDown).toHaveBeenCalledWith(expect.objectContaining({ key: 'ArrowUp' }))
  })
})
