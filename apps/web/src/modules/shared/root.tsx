import React, { useEffect } from 'react'
import { Outlet, useNavigate } from '@tanstack/react-router'

import { useListCities } from '#city/hooks'
import { readStoredLocation } from '#location/storage'

interface Props {
  children?: React.ReactNode
}

/**
 * Landing (slice 057): `/` opens the city dashboard in the main panel, the map centred on that city — the last city
 * played when it still exists, else the first one.
 */
export const SharedRoot: React.FC<Props> = ({ children }) => {
  const { data: citiesData } = useListCities()
  const navigate = useNavigate()

  useEffect(() => {
    const cities = citiesData?.cities ?? []
    if (!cities.length) return
    const stored = readStoredLocation()
    const cityId = stored?.kind === 'city' && cities.some(city => city.id === stored.id) ? stored.id : cities[0].id
    // `void`: the router reports a failed navigation itself (error component); nothing waits for it.
    void navigate({ to: `/city/${cityId}/base`, replace: true })
  }, [ citiesData, navigate ])

  return children ? <>{children}</> : <Outlet />
}
