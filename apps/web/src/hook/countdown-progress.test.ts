import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useCountdownProgress, type UseCountdownProgressParams } from '#hook/countdown-progress'

describe('useCountdownProgress', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: [ 'Date', 'requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout' ] })
    vi.setSystemTime(50_000)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const render = (initial: UseCountdownProgressParams) =>
    renderHook((props: UseCountdownProgressParams) => useCountdownProgress(props), { initialProps: initial })

  it('measures the elapsed share between the start and the end', () => {
    const { result } = render({ startAt: 0, endAt: 100_000 })

    expect(result.current.elapsedProgress).toBeCloseTo(0.5)
    expect(result.current.remainingSeconds).toBe(50)

    act(() => {
      vi.setSystemTime(75_000)
      vi.advanceTimersByTime(50)
    })

    expect(result.current.elapsedProgress).toBeCloseTo(0.75)
  })

  it('never moves back for the same job when a refetch brings a later end', () => {
    const { result, rerender } = render({ startAt: 0, endAt: 100_000 })
    expect(result.current.elapsedProgress).toBeCloseTo(0.5)

    // Same start, later end (stale cache, rounding): 50 / 120 would show the bar going back.
    act(() => {
      rerender({ startAt: 0, endAt: 120_000 })
    })
    expect(result.current.elapsedProgress).toBeCloseTo(0.5)

    act(() => {
      vi.setSystemTime(90_000)
      vi.advanceTimersByTime(50)
    })
    expect(result.current.elapsedProgress).toBeCloseTo(0.75)
  })

  it('starts over when the next job (another start) takes over', () => {
    const { result, rerender } = render({ startAt: 0, endAt: 100_000 })
    expect(result.current.elapsedProgress).toBeCloseTo(0.5)

    act(() => {
      rerender({ startAt: 45_000, endAt: 145_000 })
    })
    expect(result.current.elapsedProgress).toBeCloseTo(0.05)
  })

  it('keeps a stable progress while the same start and end come back', () => {
    const { result, rerender } = render({ startAt: 10_000, endAt: 90_000 })
    const first = result.current.elapsedProgress

    act(() => {
      rerender({ startAt: 10_000, endAt: 90_000 })
    })

    expect(result.current.elapsedProgress).toBeCloseTo(first)
    expect(first).toBeCloseTo(0.5)
  })

  it('is empty without an end, and after a reset', () => {
    const { result } = render({})
    expect(result.current).toMatchObject({ remainingSeconds: 0, elapsedProgress: 0 })

    const running = render({ startAt: 0, endAt: 100_000 })
    act(() => running.result.current.reset())
    expect(running.result.current).toMatchObject({ remainingSeconds: 0, elapsedProgress: 0 })
  })

  it('counts down without a bar when the start is unknown', () => {
    const { result } = render({ endAt: 60_000 })
    expect(result.current).toMatchObject({ remainingSeconds: 10, elapsedProgress: 0 })

    act(() => {
      vi.setSystemTime(55_000)
      vi.advanceTimersByTime(50)
    })
    expect(result.current).toMatchObject({ remainingSeconds: 5, elapsedProgress: 0 })
  })

  it('calls onDone once when the countdown ends', () => {
    const onDone = vi.fn()
    const { result } = render({ startAt: 0, endAt: 52_000, onDone })

    act(() => {
      vi.setSystemTime(53_000)
      vi.advanceTimersByTime(50)
    })
    act(() => {
      vi.advanceTimersByTime(200)
    })

    expect(onDone).toHaveBeenCalledTimes(1)
    expect(result.current).toMatchObject({ remainingSeconds: 0, elapsedProgress: 1 })
  })

  it('calls onDone at once for a job already over', () => {
    const onDone = vi.fn()
    const { result } = render({ startAt: 0, endAt: 40_000, onDone })

    expect(onDone).toHaveBeenCalledTimes(1)
    expect(result.current.remainingSeconds).toBe(0)
  })

  it('calls onTick each time more than the tick duration went by', () => {
    const onTick = vi.fn()
    render({ startAt: 0, endAt: 100_000, onTick, tickDuration: 2 })

    act(() => {
      vi.setSystemTime(52_000)
      vi.advanceTimersByTime(50)
    })
    expect(onTick).not.toHaveBeenCalled()

    act(() => {
      vi.setSystemTime(54_000)
      vi.advanceTimersByTime(50)
    })
    expect(onTick).toHaveBeenCalledTimes(1)
  })
})
