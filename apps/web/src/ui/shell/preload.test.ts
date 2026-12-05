import type { AnyRoute } from '@tanstack/react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('#ui/shell/world-layout', () => ({ WorldLayout: () => null }))
vi.mock('#map/world', () => ({ World: () => null }))
vi.mock('#auth/realtime', () => ({ registerRealtimeListeners: () => undefined }))

import { ChunkRouter, prefetchGameScreens, preloadGameShell, whenIdle } from '#ui/shell/preload'

const ROUTE_IDS = [
  '__root__', '/_shared', '/_shared/', '/city/$cityId', '/city/$cityId/base/', '/city/$cityId/base/building', '/ranking',
  '/admin', '/admin/', '/admin/combat-simulator', '/alliance/$allianceId',
]

const fakeRouter = (load: (route: AnyRoute) => Promise<unknown> = async () => undefined) => {
  const loaded: string[] = []
  const router: ChunkRouter = {
    routesById: Object.fromEntries(ROUTE_IDS.map(id => [ id, { id } as unknown as AnyRoute ])),
    loadRouteChunk: route => {
      loaded.push(route.id)
      return load(route).then(() => undefined)
    },
  }
  return { router, loaded }
}

describe('preloading (slice 072 §5)', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('loads the routes between the login and the city dashboard', () => {
    const { router, loaded } = fakeRouter()
    preloadGameShell(router)
    expect(loaded).toEqual([ '/_shared', '/city/$cityId', '/city/$cityId/base/' ])
  })

  it('prefetches every game screen but the operator console', () => {
    const { router, loaded } = fakeRouter()
    prefetchGameScreens(router)
    expect(loaded).toEqual([
      '__root__', '/_shared', '/_shared/', '/city/$cityId', '/city/$cityId/base/', '/city/$cityId/base/building', '/ranking',
      '/alliance/$allianceId',
    ])
  })

  it('ignores a failed preload: the route shows the reload notice if it is opened', async () => {
    const failure = vi.fn()
    window.addEventListener('unhandledrejection', failure)
    const { router } = fakeRouter(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')))
    preloadGameShell(router)
    prefetchGameScreens(router)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(failure).not.toHaveBeenCalled()
    window.removeEventListener('unhandledrejection', failure)
  })

  it('waits for the browser to be idle, or two seconds without requestIdleCallback', () => {
    const task = vi.fn()
    const idle = vi.fn(() => 7)
    const cancel = vi.fn()
    vi.stubGlobal('requestIdleCallback', idle)
    vi.stubGlobal('cancelIdleCallback', cancel)
    whenIdle(task)()
    expect(idle).toHaveBeenCalledWith(task, { timeout: 10_000 })
    expect(cancel).toHaveBeenCalledWith(7)

    vi.unstubAllGlobals()
    vi.stubGlobal('requestIdleCallback', undefined)
    vi.useFakeTimers()
    whenIdle(task)
    vi.advanceTimersByTime(1_999)
    expect(task).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(task).toHaveBeenCalledTimes(1)
  })
})
