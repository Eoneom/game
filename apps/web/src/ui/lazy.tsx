import React, { Suspense } from 'react'
import { ErrorComponent, createLazyRoute, type AnyRoute, type AnyRouter, type ErrorComponentProps } from '@tanstack/react-router'
import classNames from 'classnames'

import { Button } from '#ui/button'
import { Loading } from '#ui/state'

/**
 * Code splitting (slice 072 §5): screens, the game shell and the map are separate chunks, loaded on demand. A chunk
 * that cannot be fetched is almost always an open tab older than the last deploy, whose files are gone: the browsers'
 * messages below (Chromium, Firefox, Safari, Vite's preload helper) are told apart from real errors.
 */
const CHUNK_ERROR_MESSAGE = /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/

export const isChunkLoadError = (error: unknown): boolean =>
  error instanceof Error && (error.name === 'ChunkLoadError' || CHUNK_ERROR_MESSAGE.test(error.message))

/** Reloads the page (a seam for tests). */
const reloadPage = (): void => window.location.reload()

/** A screen whose code could not be loaded: the page must be reloaded to fetch the deployed version. */
export const ChunkErrorNotice: React.FC<{ onReload?: () => void, className?: string }> = ({ onReload = reloadPage, className }) => (
  <div role="alert" className={classNames('flex flex-col items-start gap-3 p-4 text-body text-amber', className)}>
    <p className="m-0">Cet écran n’a pas pu être chargé. Une nouvelle version du jeu a sans doute été déployée : rechargez la page.</p>
    <Button onClick={onReload}>Recharger la page</Button>
  </div>
)

/** The router's error screen: the reload notice for a missing chunk, the router's own screen for anything else. */
export const RouteError: React.FC<ErrorComponentProps> = props =>
  isChunkLoadError(props.error) ? <ChunkErrorNotice /> : <ErrorComponent {...props} />

/**
 * A route chunk that fails to load must not take the page down: TanStack Router (1.168) leaves the whole page blank
 * when a `.lazy()` import rejects. Each lazy route's loader is wrapped so a failure becomes a screen that throws it;
 * the route's error boundary then shows `RouteError` (the reload notice) inside the panel, and the shell stays.
 */
export const guardLazyRoutes = (routes: AnyRouter['routesById']): void => {
  for (const route of Object.values<AnyRoute>(routes)) {
    const load = route.lazyFn
    if (!load) continue
    route.lazyFn = () => load().catch((error: unknown) => createLazyRoute(route.id as never)({
      component: () => {
        throw error
      },
    }))
  }
}

interface BoundaryProps {
  children: React.ReactNode
  className?: string
}

/** Catches a failed chunk below it; any other error goes on to the router's error screen. */
class ChunkErrorBoundary extends React.Component<BoundaryProps, { error: unknown }> {
  state: { error: unknown } = { error: null }

  static getDerivedStateFromError(error: unknown) {
    return { error }
  }

  render() {
    const { error } = this.state
    if (error == null) return this.props.children
    if (!isChunkLoadError(error)) throw error
    return <ChunkErrorNotice className={this.props.className} />
  }
}

/** A lazy component in place: the shared « Chargement… » while its chunk loads, the reload notice if it fails. */
export const LazyBoundary: React.FC<BoundaryProps & { label?: string }> = ({ children, label, className }) => (
  <ChunkErrorBoundary className={className}>
    <Suspense fallback={<Loading label={label} className={className} />}>
      {children}
    </Suspense>
  </ChunkErrorBoundary>
)
