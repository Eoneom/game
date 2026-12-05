import type { AnyRoute, AnyRouter } from '@tanstack/react-router'

/**
 * Preloading (slice 072 §5). The entry holds the landing page and the login; the game is split into chunks:
 * - the game shell (HUD, dock, chat, tutorial) and the world (the map and Konva), loaded when a session exists;
 * - one chunk per screen (`routes/**\/*.lazy.tsx`), loaded with its route;
 * - the operator console, loaded only on `/admin`.
 */
export const loadWorldLayout = () => import('#ui/shell/world-layout')
export const loadWorld = () => import('#map/world')
const loadRealtime = () => import('#auth/realtime')

/** What preloading needs from the router (the real one, or a stub in tests). */
export type ChunkRouter = Pick<AnyRouter, 'routesById' | 'loadRouteChunk'>

/** Login lands on the city dashboard through `/` (slice 057): the routes between them. */
const LOGIN_LANDING_ROUTE_IDS = [ '/_shared', '/city/$cityId', '/city/$cityId/base/' ]

const ignore = () => undefined

const loadRoute = (router: ChunkRouter, route: AnyRoute | undefined): void => {
  if (!route) return
  // A failed preload is not an error yet: the route shows the reload notice if the player opens it.
  void Promise.resolve(router.loadRouteChunk(route)).catch(ignore)
}

/**
 * Starts loading the game shell, the world, the realtime listeners and the dashboard: when the visitor opens the login
 * or signup form, and as soon as a session exists (in parallel with the cities request). Calling it again costs nothing.
 */
export const preloadGameShell = (router: ChunkRouter): void => {
  void loadWorldLayout().catch(ignore)
  void loadWorld().catch(ignore)
  void loadRealtime().catch(ignore)
  for (const id of LOGIN_LANDING_ROUTE_IDS) loadRoute(router, router.routesById[id])
}

/**
 * Once the game shell is shown, the other game screens load in the background, when the browser is idle. Navigation
 * stays instant, and a tab left open keeps every screen in memory: a later deploy, which removes the old chunk files,
 * cannot break it until it reloads. The operator console stays out (admins only).
 */
export const prefetchGameScreens = (router: ChunkRouter): void => {
  for (const [ id, route ] of Object.entries<AnyRoute>(router.routesById)) {
    if (id === '/admin' || id.startsWith('/admin/')) continue
    loadRoute(router, route)
  }
}

/** Runs `task` when the browser is idle (after `fallbackMs` where `requestIdleCallback` is missing); returns a cancel. */
export const whenIdle = (task: () => void, fallbackMs = 2_000): (() => void) => {
  if (typeof window.requestIdleCallback === 'function') {
    const handle = window.requestIdleCallback(task, { timeout: 10_000 })
    return () => window.cancelIdleCallback(handle)
  }
  const timer = window.setTimeout(task, fallbackMs)
  return () => window.clearTimeout(timer)
}
