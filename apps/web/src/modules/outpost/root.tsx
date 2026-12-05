import React, { useEffect } from 'react'
import { Outlet, useNavigate } from '@tanstack/react-router'
import { pushRadio } from '#ui/radio/store'

import { useLocation } from '#location/context'
import { useListOutposts, useGetOutpost } from '#outpost/hooks'
import { useGetCity, useListCities } from '#city/hooks'

interface Props {
  outpostId: string
}

export const OutpostRoot: React.FC<Props> = ({ outpostId }) => {
  const { setOutpost, setCity } = useLocation()
  const navigate = useNavigate()

  const { data: outpost } = useGetOutpost(outpostId)
  const { data: outpostsData } = useListOutposts()
  const outposts = outpostsData?.outposts
  const { data: citiesData } = useListCities()
  const firstCityId = citiesData?.cities[0]?.id
  useGetCity(firstCityId)

  useEffect(() => {
    setOutpost(outpostId)
  }, [ outpostId, setOutpost ])

  // redirect if outpost no longer exists
  useEffect(() => {
    if (!outposts) return
    const outpostExists = outposts.some(o => o.id === outpostId)
    if (!outpostExists && outpost === undefined) return // still loading
    if (!outpostExists) {
      const cityId = citiesData?.cities[0]?.id
      if (!cityId) return
      pushRadio({ channel: 'alerte', text: 'L\'avant-poste temporaire a été supprimé' })
      setCity(cityId)
      // `void`: the router reports a failed navigation itself (error component); nothing waits for it.
      void navigate({ to: `/city/${cityId}/base` })
    }
  }, [ outposts, outpostId, outpost, citiesData, setCity, navigate ])

  return <Outlet />
}
