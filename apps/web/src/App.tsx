import React, { lazy, useCallback, useEffect, useRef } from 'react'
import { Outlet, useNavigate, useRouter, useRouterState } from '@tanstack/react-router'

import { AuthUnauthenticated } from '#auth/unauthenticated'
import { useAuth } from '#auth/context'
import { useClearInvalidSession, useInitStoredToken } from '#auth/hooks'
import { isInvalidSessionError } from '#auth/session'
import { useListCities } from '#city/hooks'
import { useRestoreLocation } from '#location/restore'
import { LazyBoundary } from '#ui/lazy'
import { RadioStack } from '#ui/radio/stack'
import { Loading } from '#ui/state'
import { loadWorldLayout, preloadGameShell } from '#ui/shell/preload'

/** The game shell is its own chunk (slice 072 §5): the landing page and the login load without it. */
const WorldLayout = lazy(() => loadWorldLayout().then(module => ({ default: module.WorldLayout })))

/** Radio messages outside the game shell (login, operator console): bottom-left of the page. */
const PAGE_RADIO_CLASS = 'fixed bottom-4 left-4 z-50 w-[30rem] max-w-[calc(100%-2rem)]'

const TERMINAL_LOADING_LABEL = 'Chargement du terminal…'
const TERMINAL_LOADING_CLASS = 'flex min-h-screen items-center justify-center'

const App: React.FC = () => {
  useInitStoredToken()
  useRestoreLocation()

  // The layout follows the route once it is rendered: while an admin page is still loading, the outlet keeps drawing
  // the previous screen, which may need the world's providers (the city dashboard reads the resource panel).
  const is_admin_route = useRouterState({
    select: state => (state.resolvedLocation ?? state.location).pathname.startsWith('/admin'),
  })
  const { token } = useAuth()
  const { data: citiesData, error, isPending } = useListCities()
  useClearInvalidSession(error)

  // The game shell and the dashboard load while the player logs in, or with the cities request of a stored session.
  const router = useRouter()
  const preloadShell = useCallback(() => preloadGameShell(router), [ router ])
  useEffect(() => {
    if (token) preloadShell()
  }, [ token, preloadShell ])

  const sessionInvalid = error != null && isInvalidSessionError(error.message)

  // Login lands on the city dashboard with the map centred on the city (slice 057): `/` redirects there.
  const navigate = useNavigate()
  const previousToken = useRef(token)
  useEffect(() => {
    // `void`: the router reports a failed navigation itself (error component); nothing waits for it.
    if (!previousToken.current && token) void navigate({ to: '/', search: { x: undefined, y: undefined, detail: undefined }, replace: true })
    previousToken.current = token
  }, [ token, navigate ])

  if (!token || sessionInvalid) {
    return (
      <>
        <AuthUnauthenticated onLoginIntent={preloadShell} />
        <RadioStack className={PAGE_RADIO_CLASS} />
      </>
    )
  }

  // Operator console (slice 021): full pages in their own layout, without the world (slice 057).
  if (is_admin_route) {
    return (
      <>
        <Outlet />
        <RadioStack className={PAGE_RADIO_CLASS} />
      </>
    )
  }

  if (isPending || !citiesData?.cities.length) {
    return <Loading label={TERMINAL_LOADING_LABEL} className={TERMINAL_LOADING_CLASS} />
  }

  // Game shell (slice 057): HUD, dock, the world behind the panels, radio, chat.
  return (
    <LazyBoundary label={TERMINAL_LOADING_LABEL} className={TERMINAL_LOADING_CLASS}>
      <WorldLayout />
    </LazyBoundary>
  )
}

export default App
