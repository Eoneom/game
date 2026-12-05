import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { type Coordinates, TerritoryError, WORLD_SIZE } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { useAuth } from '#auth/context'
import { boundsContain, paddedBounds, type ViewportBounds } from '#map/viewport'

/** Territory reads of slice 065, invalidated on `world:territory-updated` (`territory/ws-listener.ts`). */
export const territoryKeys = {
  all: [ 'world', 'territory' ] as const,
  in: (bounds: ViewportBounds) => [ 'world', 'territory', bounds.min_x, bounds.max_x, bounds.min_y, bounds.max_y ] as const,
}

const WORLD_BOUNDS: ViewportBounds = { min_x: 1, max_x: WORLD_SIZE, min_y: 1, max_y: WORLD_SIZE }
const TERRITORY_DEBOUNCE_MS = 150

/** Whether the bounds of a territory query key meet the changed bounds of a `world:territory-updated`. */
export const territoryKeyIntersects = (queryKey: readonly unknown[], changed: ViewportBounds): boolean => {
  if (queryKey[0] !== 'world' || queryKey[1] !== 'territory') return false
  const [ , , min_x, max_x, min_y, max_y ] = queryKey as [ string, string, number, number, number, number ]
  if ([ min_x, max_x, min_y, max_y ].some(value => typeof value !== 'number')) return true
  return min_x <= changed.max_x && max_x >= changed.min_x && min_y <= changed.max_y && max_y >= changed.min_y
}

/**
 * Claimed cells around the drawn range (slice 065 §6), with the rhythm of the markers: bounds padded by 50 %,
 * refetched 150 ms after the range leaves the last fetched bounds. Always read (the cell menu needs it), drawn only
 * while the « Territoires » layer is on.
 */
export const useWorldTerritory = (range: ViewportBounds | null) => {
  const { token } = useAuth()
  const [ bounds, setBounds ] = useState<ViewportBounds | null>(null)

  useEffect(() => {
    if (!range) return
    if (bounds && boundsContain(bounds, range)) return
    if (!bounds) {
      setBounds(paddedBounds(range))
      return
    }
    const timer = setTimeout(() => setBounds(paddedBounds(range)), TERRITORY_DEBOUNCE_MS)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the range is compared by its bounds, not by object identity.
  }, [ range?.min_x, range?.max_x, range?.min_y, range?.max_y, bounds ])

  return useQuery({
    queryKey: territoryKeys.in(bounds ?? WORLD_BOUNDS),
    queryFn: async () => {
      if (!token || !bounds) throw new Error('no token')
      const res = await client.world.territory(token, bounds)
      if (isError(res)) throw new Error(res.error_code)
      if (!res.data) throw new Error('no data')
      return res.data
    },
    enabled: !!token && !!bounds,
    placeholderData: keepPreviousData,
  })
}

/* Movements whose « Voir sur la carte » answered `territory:passage-not-visible`, shared by the radio and the reports. */
let gone = new Set<string>()
const listeners = new Set<() => void>()

const markPassageGone = (movement_id: string): void => {
  if (gone.has(movement_id)) return
  gone = new Set(gone).add(movement_id)
  listeners.forEach(listener => listener())
}

export const isPassageGone = (movement_id: string): boolean => gone.has(movement_id)

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const usePassageGone = (movement_id: string): boolean =>
  useSyncExternalStore(subscribe, () => gone.has(movement_id), () => gone.has(movement_id))

/** Tests: forget the movements marked gone. */
export const resetPassageGone = (): void => {
  gone = new Set()
  listeners.forEach(listener => listener())
}

/**
 * `GET /world/territory/passage/:movement_id`: the movement's current cell, or `null` once it left the viewer's land
 * (the movement is then marked gone). Other errors are thrown.
 */
export const fetchPassagePosition = async (token: string, movement_id: string): Promise<Coordinates | null> => {
  const res = await client.world.territoryPassage(token, movement_id)
  if (isError(res)) {
    if (res.error_code === TerritoryError.PASSAGE_NOT_VISIBLE) {
      markPassageGone(movement_id)
      return null
    }
    throw new Error(res.error_code)
  }
  return res.data?.coordinates ?? null
}

/** « Voir sur la carte » of a passage: centres the map on the movement, or marks it gone. */
export const useShowPassage = (showOnMap: (coordinates: Coordinates) => void) => {
  const { token } = useAuth()
  return useCallback(async (movement_id: string): Promise<void> => {
    if (!token) return
    const coordinates = await fetchPassagePosition(token, movement_id)
    if (coordinates) showOnMap(coordinates)
  }, [ token, showOnMap ])
}
