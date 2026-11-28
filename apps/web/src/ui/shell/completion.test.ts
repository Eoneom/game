import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const fx = vi.hoisted(() => ({ burst: vi.fn() }))
vi.mock('#ui/fx', () => ({ triggerFxBurst: fx.burst }))

import { burstOnDock, clearUnseen, notifyCompletion, resetUnseen, useUnseenCount } from '#ui/shell/completion'

const mockReducedMotion = (reduced: boolean) => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: reduced }) as unknown as typeof window.matchMedia
}

describe('completion effects (slice 057)', () => {
  beforeEach(() => {
    resetUnseen()
    fx.burst.mockReset()
    mockReducedMotion(false)
    document.body.innerHTML = '<a data-dock-entry="buildings"></a><a data-dock-entry="technologies"></a>'
    const icon = document.querySelector('[data-dock-entry="technologies"]') as HTMLElement
    icon.getBoundingClientRect = () => ({ left: 8, top: 160, width: 48, height: 48 } as DOMRect)
    window.history.replaceState(null, '', '/city/c1/base/')
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('bursts on the matching dock icon and lights it', () => {
    burstOnDock('technologies', 10_000)
    expect(fx.burst).toHaveBeenCalledWith(32, 184)
    expect(document.querySelector('[data-dock-entry="technologies"]')).toHaveClass('dock-glow')
  })

  it('throttles bursts per icon and skips them under reduced motion', () => {
    burstOnDock('technologies', 10_000)
    burstOnDock('technologies', 11_000)
    expect(fx.burst).toHaveBeenCalledTimes(1)
    mockReducedMotion(true)
    burstOnDock('buildings', 20_000)
    expect(fx.burst).toHaveBeenCalledTimes(1)
  })

  it('counts finished items not yet seen, resets when the panel opens, and skips the open panel', () => {
    const { result } = renderHook(() => useUnseenCount('buildings'))
    act(() => {
      notifyCompletion('buildings')
      notifyCompletion('buildings')
    })
    expect(result.current).toBe(2)
    act(() => clearUnseen('buildings'))
    expect(result.current).toBe(0)

    window.history.replaceState(null, '', '/city/c1/base/building')
    act(() => notifyCompletion('buildings'))
    expect(result.current).toBe(0)
  })
})
