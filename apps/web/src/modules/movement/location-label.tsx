import React, { useMemo } from 'react'
import { Coordinates } from '@eoneom/api-client'

import { formatCoordinates } from '#helpers/coordinates'
import { CoordinatesLink } from '#ui/coordinates-link'
import { useListCities } from '#city/hooks'
import { useListOutposts } from '#outpost/hooks'
import { useMyAlliance } from '#alliance/hooks'

/** Places the movements page can name (slice 045). */
export interface LocationDirectory {
  cities: { id: string; name: string; coordinates: Coordinates }[]
  outposts: { id: string; coordinates: Coordinates }[]
  /** Cities of the other members of the player's alliance. */
  allied_cities: { tag: string; name: string; coordinates: Coordinates }[]
}

const at = (coordinates: Coordinates) => (entry: { coordinates: Coordinates }) =>
  entry.coordinates.x === coordinates.x && entry.coordinates.y === coordinates.y

/** Name of a known place: « Alpha », « Avant-poste », « [TAG] Bastion », else `null`. */
const locationName = (coordinates: Coordinates, directory: LocationDirectory): string | null => {
  const city = directory.cities.find(at(coordinates))
  if (city) return city.name
  if (directory.outposts.some(at(coordinates))) return 'Avant-poste'
  const allied = directory.allied_cities.find(at(coordinates))
  return allied ? `[${allied.tag}] ${allied.name}` : null
}

/** Text form for options, picker buttons and titles: « Alpha (3, 4) », « Avant-poste (5, 6) », else « (9, 9) ». */
export const formatLocationLabel = (coordinates: Coordinates, directory: LocationDirectory): string => {
  const name = locationName(coordinates, directory)
  return name ? `${name} ${formatCoordinates(coordinates)}` : formatCoordinates(coordinates)
}

/** Location label (slice 067): the place name and a coordinates link. */
export const LocationLabel: React.FC<{ coordinates: Coordinates, directory: LocationDirectory, centreOnly?: boolean }> = ({ coordinates, directory, centreOnly }) => {
  const name = locationName(coordinates, directory)
  const link = <CoordinatesLink coordinates={coordinates} centreOnly={centreOnly} />
  return name ? <span>{name} {link}</span> : link
}

/** Own cities (`GET /city` coordinates), own outposts and allied cities, from the shared caches. */
export const useLocationDirectory = (): LocationDirectory => {
  const { data: cities } = useListCities()
  const { data: outposts } = useListOutposts()
  const { data: myAlliance } = useMyAlliance()

  return useMemo(() => {
    const alliance = myAlliance?.alliance
    return {
      cities: (cities?.cities ?? []).map(({ id, name, coordinates }) => ({ id, name, coordinates })),
      outposts: (outposts?.outposts ?? []).map(({ id, coordinates }) => ({ id, coordinates })),
      allied_cities: alliance
        ? alliance.members
          .filter(member => member.player_id !== myAlliance.viewer_player_id)
          .flatMap(member => member.cities.map(city => ({
            tag: alliance.tag,
            name: city.name,
            coordinates: city.coordinates,
          })))
        : [],
    }
  }, [ cities, outposts, myAlliance ])
}
