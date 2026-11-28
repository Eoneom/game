import React, { useEffect, useRef } from 'react'
import { Outlet, useNavigate, useRouterState } from '@tanstack/react-router'

import { AuthUnauthenticated } from '#auth/unauthenticated'
import { useAuth } from '#auth/context'
import { useClearInvalidSession, useInitStoredToken } from '#auth/hooks'
import { isInvalidSessionError } from '#auth/session'
import { useListCities } from '#city/hooks'
import { useRestoreLocation } from '#location/restore'
import { RadioStack } from '#ui/radio/stack'
import { WorldLayout } from '#ui/shell/world-layout'

/** Radio messages outside the game shell (login, operator console): bottom-left of the page. */
const PAGE_RADIO_CLASS = 'fixed bottom-4 left-4 z-50 w-[30rem] max-w-[calc(100%-2rem)]'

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

  const sessionInvalid = error != null && isInvalidSessionError(error.message)

  // Login lands on the city dashboard with the map centred on the city (slice 057): `/` redirects there.
  const navigate = useNavigate()
  const previousToken = useRef(token)
  useEffect(() => {
    if (!previousToken.current && token) navigate({ to: '/', search: { x: undefined, y: undefined, detail: undefined }, replace: true })
    previousToken.current = token
  }, [ token, navigate ])

  if (!token || sessionInvalid) {
    return (
      <>
        <AuthUnauthenticated />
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
    return (
      <div className="flex min-h-screen items-center justify-center text-amber">
        Chargement du terminal…
      </div>
    )
  }

  // Game shell (slice 057): HUD, dock, the world behind the panels, radio, chat.
  return <WorldLayout />
}

export default App
