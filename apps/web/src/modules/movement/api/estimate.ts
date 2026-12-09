import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { Coordinates, MovementAction, Resource, TroopCode, TroopError } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { useAuth } from '#auth/context'
import { markMovementEnded } from '#troop/hooks'

interface MovementEstimateInput {
  origin: Coordinates
  /** Absent for an `intercept`: the server picks the meeting cell (slice 068 §6.2). */
  destination?: Coordinates
  troops: { code: TroopCode; count: number }[]
  /** Transport cargo only. */
  resources?: Resource
  /** `collect` on the origin's own cell gets the fixed local pickup duration (slice 048). */
  action?: MovementAction
  /** « Modifier » preview (slice 068 §5): from the movement's current cell, regrouping included. */
  movement_id?: string
  /** The movement an `intercept` hunts (slice 068 §6). */
  target_movement_id?: string
}

/** Actions the server needs to know to estimate: local pickups, and interceptions and ambushes (slice 068). */
const ESTIMATED_ACTIONS = new Set<MovementAction>([ MovementAction.COLLECT, MovementAction.INTERCEPT, MovementAction.AMBUSH ])

const ESTIMATE_DEBOUNCE_MS = 300

const useDebouncedValue = <T>(value: T, delay: number): T => {
  const [ debounced, setDebounced ] = useState(value)
  const key = JSON.stringify(value)

  useEffect(() => {
    const timeout = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the serialised key stands for the value: a new object with the same content does not restart the delay.
  }, [ key, delay ])

  return debounced
}

/**
 * `POST /troop/movement/estimate` keyed by origin, destination, troops and cargo, 300 ms after the last edit
 * (slice 045). `duration` is in seconds.
 */
export const useMovementEstimate = (input: MovementEstimateInput | null) => {
  const { token } = useAuth()
  const queryClient = useQueryClient()
  const debounced = useDebouncedValue(input, ESTIMATE_DEBOUNCE_MS)

  return useQuery({
    queryKey: [ 'movement', 'estimate', debounced ] as const,
    queryFn: async () => {
      if (!token || !debounced) throw new Error('no token')
      const res = await client.troop.estimateMovement(token, {
        origin: debounced.origin,
        destination: debounced.destination,
        troop_codes: debounced.troops.map(troop => troop.code),
        troops: debounced.troops,
        resources: debounced.resources,
        ...(debounced.action && ESTIMATED_ACTIONS.has(debounced.action) ? { action: debounced.action } : {}),
        ...(debounced.movement_id ? { movement_id: debounced.movement_id } : {}),
        ...(debounced.target_movement_id ? { target_movement_id: debounced.target_movement_id } : {}),
      })
      if (isError(res)) {
        // « Modifier » sent as the movement arrives (slice 068): it has ended, not failed. The wizard says so.
        if (debounced.movement_id && res.error_code === TroopError.MOVEMENT_NOT_FOUND) {
          await markMovementEnded(queryClient, debounced.movement_id)
          return null
        }
        throw new Error(res.error_code)
      }
      if (!res.data) throw new Error('no data')
      return res.data
    },
    enabled: !!token && !!debounced && debounced.troops.length > 0,
    placeholderData: keepPreviousData,
    retry: false,
  })
}
