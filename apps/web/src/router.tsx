import React from 'react'
import { createRouter } from '@tanstack/react-router'

import { RouteError, guardLazyRoutes } from '#ui/lazy'
import { Loading } from '#ui/state'
import { routeTree } from './routeTree.gen'

/**
 * Every screen is its own chunk (`routes/**\/*.lazy.tsx`, slice 072 §5). Hovering or focusing a link loads the chunk
 * of its route (`intent`), so a click opens it at once; a chunk that is still loading shows « Chargement… », and one
 * that cannot be fetched (an open tab after a deploy) offers to reload the page, in place of the screen.
 */
export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  defaultPendingComponent: () => <Loading className="p-4" />,
  defaultErrorComponent: RouteError,
})

guardLazyRoutes(router.routesById)

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
