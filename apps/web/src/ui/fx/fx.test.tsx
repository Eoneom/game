import React from 'react'
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FxLayer, triggerFxBurst } from '#ui/fx'

/** A 2D context that records the particles drawn (one `arc` + `fill` each) and the frame clears. */
const recordingContext = () => {
  const calls = { arc: 0, fill: 0, clearRect: 0, fillStyles: [] as string[] }
  const context = {
    clearRect: () => { calls.clearRect += 1 },
    beginPath: () => undefined,
    arc: () => { calls.arc += 1 },
    fill: () => { calls.fill += 1 },
    set fillStyle(value: string) { calls.fillStyles.push(value) },
  }
  return { context, calls }
}

describe('FxLayer completion bursts', () => {
  let frames: FrameRequestCallback[]
  let recording: ReturnType<typeof recordingContext>
  const originalMatchMedia = window.matchMedia

  /** Runs the next animation frame. */
  const step = () => act(() => {
    const callback = frames.shift()
    callback?.(performance.now())
  })

  const setReducedMotion = (reduced: boolean) => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: reduced }) as unknown as typeof window.matchMedia
  }

  beforeEach(() => {
    frames = []
    recording = recordingContext()
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(recording.context as never)
    setReducedMotion(false)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    window.matchMedia = originalMatchMedia
    Object.defineProperty(document, 'hidden', { value: false, configurable: true })
  })

  it('is a decorative canvas sized to the window', () => {
    const { container } = render(<FxLayer />)

    const canvas = container.querySelector('canvas') as HTMLCanvasElement
    expect(canvas).toHaveAttribute('aria-hidden')
    expect(canvas.width).toBe(window.innerWidth)
    expect(canvas.height).toBe(window.innerHeight)
  })

  it('draws a burst of 18 particles that fade out, from the given point', () => {
    render(<FxLayer />)
    step()
    expect(recording.calls.arc).toBe(0)

    act(() => triggerFxBurst(100, 200))
    step()

    expect(recording.calls.arc).toBe(18)
    expect(recording.calls.fill).toBe(18)
    expect(recording.calls.fillStyles[0]).toMatch(/^rgba\(232, 197, 71, 0\.\d+\)$/)

    for (let frame = 0; frame < 75; frame += 1) step()
    const before = recording.calls.arc
    step()
    expect(recording.calls.arc).toBe(before)
  })

  it('bursts from the centre without a point', () => {
    render(<FxLayer />)
    act(() => triggerFxBurst())
    step()

    expect(recording.calls.arc).toBe(18)
  })

  it('draws nothing while the tab is hidden', () => {
    render(<FxLayer />)
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    const cleared = recording.calls.clearRect
    act(() => triggerFxBurst(10, 10))
    step()

    expect(recording.calls.clearRect).toBe(cleared)
    expect(recording.calls.arc).toBe(0)
  })

  it('follows the window size', () => {
    const { container } = render(<FxLayer />)
    const canvas = container.querySelector('canvas') as HTMLCanvasElement

    window.innerWidth = 640
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })

    expect(canvas.width).toBe(640)
  })

  it('stays still under reduced motion', () => {
    setReducedMotion(true)
    render(<FxLayer />)

    act(() => triggerFxBurst(10, 10))

    expect(frames).toHaveLength(0)
    expect(recording.calls.arc).toBe(0)
  })

  it('stops animating once unmounted', () => {
    const { unmount } = render(<FxLayer />)
    unmount()

    act(() => triggerFxBurst(10, 10))

    expect(cancelAnimationFrame).toHaveBeenCalled()
  })
})
