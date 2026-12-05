import React, { lazy } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import {
  Outlet,
  RouterProvider,
  createLazyRoute,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { describe, expect, it, vi } from 'vitest'

import { ChunkErrorNotice, LazyBoundary, RouteError, guardLazyRoutes, isChunkLoadError } from '#ui/lazy'
import { Loading } from '#ui/state'

/** What the browsers throw when a chunk of an older deploy is gone (slice 072 §5). */
const missingChunk = () => new TypeError('Failed to fetch dynamically imported module: https://eoneom.test/assets/page-old.js')

describe('lazy chunks (slice 072 §5)', () => {
  it('tells a missing chunk from other errors', () => {
    expect(isChunkLoadError(missingChunk())).toBe(true)
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module: /assets/a.js'))).toBe(true)
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/a.css'))).toBe(true)
    expect(isChunkLoadError(new Error('city:not-found'))).toBe(false)
    expect(isChunkLoadError('Failed to fetch dynamically imported module')).toBe(false)
    expect(isChunkLoadError(null)).toBe(false)
  })

  it('offers to reload the page', () => {
    const onReload = vi.fn()
    render(<ChunkErrorNotice onReload={onReload} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Cet écran n’a pas pu être chargé')
    fireEvent.click(screen.getByRole('button', { name: 'Recharger la page' }))
    expect(onReload).toHaveBeenCalledTimes(1)
  })

  it('shows « Chargement… » while a lazy component loads, then the component', async () => {
    let resolve: (module: { default: React.FC }) => void = () => undefined
    const Screen = lazy(() => new Promise<{ default: React.FC }>(next => {
      resolve = next
    }))
    render(<LazyBoundary label="Chargement de la carte…"><Screen /></LazyBoundary>)
    expect(screen.getByRole('status')).toHaveTextContent('Chargement de la carte…')
    await act(async () => resolve({ default: () => <p>carte</p> }))
    expect(screen.getByText('carte')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('shows the reload notice in place when the chunk is gone', async () => {
    const Screen = lazy(() => Promise.reject(missingChunk()))
    render(<p>autour<LazyBoundary><Screen /></LazyBoundary></p>)
    expect(await screen.findByRole('alert')).toHaveTextContent('rechargez la page')
    expect(screen.getByText('autour')).toBeInTheDocument()
  })

  it('lets any other error through to the next boundary', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const Screen = lazy(() => Promise.reject(new Error('boom')))
    class Outer extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
      state = { error: null as Error | null }
      static getDerivedStateFromError(error: Error) {
        return { error }
      }
      render() {
        return this.state.error ? <p>outer:{this.state.error.message}</p> : this.props.children
      }
    }
    render(<Outer><LazyBoundary><Screen /></LazyBoundary></Outer>)
    expect(await screen.findByText('outer:boom')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    vi.mocked(console.error).mockRestore()
  })

  describe('lazy routes', () => {
    /** A router of its own, outside the app's registered route tree. */
    const renderRoute = async (lazyRoute: () => Promise<unknown>) => {
      const rootRoute = createRootRoute({ component: () => <main><Outlet /></main> })
      const index = createRoute({ getParentRoute: () => rootRoute, path: '/', component: () => <p>accueil</p> })
      const screenRoute = createRoute({ getParentRoute: () => rootRoute, path: '/ecran' }).lazy(lazyRoute as never)
      const router = createRouter({
        routeTree: rootRoute.addChildren([ index, screenRoute ]),
        history: createMemoryHistory({ initialEntries: [ '/' ] }),
        defaultPendingComponent: () => <Loading />,
        defaultErrorComponent: RouteError,
      })
      guardLazyRoutes(router.routesById)
      render(<RouterProvider router={router} />)
      expect(await screen.findByText('accueil')).toBeInTheDocument()
      await act(async () => {
        await router.navigate({ to: '/ecran' } as never).catch(() => undefined)
      })
      return router
    }

    it('opens the screen once its chunk is loaded', async () => {
      await renderRoute(async () => createLazyRoute('/ecran' as never)({ component: () => <p>écran</p> }))
      expect(await screen.findByText('écran')).toBeInTheDocument()
    })

    it('shows the reload notice in the page when the route chunk is gone (an open tab after a deploy)', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      await renderRoute(() => Promise.reject(missingChunk()))
      expect(await screen.findByRole('alert')).toHaveTextContent('Cet écran n’a pas pu être chargé')
      expect(screen.getByRole('button', { name: 'Recharger la page' })).toBeInTheDocument()
      // The layout around it stays.
      expect(screen.getByRole('main')).toContainElement(screen.getByRole('alert'))
      vi.restoreAllMocks()
    })

    it('lets any other failed import show the router error screen', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      await renderRoute(() => Promise.reject(new Error('module crashed')))
      expect(await screen.findByText('module crashed')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Recharger la page' })).not.toBeInTheDocument()
      expect(screen.getByRole('main')).toBeInTheDocument()
      vi.restoreAllMocks()
    })
  })
})
