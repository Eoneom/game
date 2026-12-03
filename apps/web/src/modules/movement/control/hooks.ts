import { useMutation, useQueryClient } from '@tanstack/react-query'
import type {
  CombatStrategy,
  Coordinates,
  MovementAction,
  Stance,
} from '@eoneom/api-client'

import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { translateErrorWithDetail } from '#helpers/error-translations'
import { formatCoordinates } from '#helpers/coordinates'
import { useAuth } from '#auth/context'
import { radioError, radioInfo } from '#ui/radio/store'
import { troopKeys } from '#troop/hooks'
import { activityKeys } from '#location/activity-hooks'
import { postKeys } from '#movement/post/hooks'

/** An API error with the server's `detail` (the reason of `movement:control-not-allowed`). */
class DetailedError extends Error {
  constructor(code: string, readonly detail?: string) {
    super(code)
  }
}

const radioDetailedError = (err: Error): void => {
  radioError(translateErrorWithDetail(err.message, err instanceof DetailedError ? err.detail : undefined))
}

/** A halt or a redirection changes the movements, the posts and the slots: everything showing them is refreshed. */
const useInvalidateControl = () => {
  const queryClient = useQueryClient()
  return (movement_id: string) => {
    queryClient.invalidateQueries({ queryKey: troopKeys.movements })
    queryClient.invalidateQueries({ queryKey: troopKeys.movement(movement_id) })
    queryClient.invalidateQueries({ queryKey: troopKeys.movementCapacity })
    queryClient.invalidateQueries({ queryKey: postKeys.list })
    queryClient.invalidateQueries({ queryKey: activityKeys.all })
  }
}

/** « Halte » (slice 068 §3): the troops stop on the last cell entered. */
export const useHaltMovement = () => {
  const { token } = useAuth()
  const invalidate = useInvalidateControl()
  return useMutation({
    mutationFn: async ({ movement_id }: { movement_id: string }) => {
      if (!token) throw new Error('no token')
      const res = await client.troop.haltMovement(token, { movement_id })
      if (isError(res)) throw new DetailedError(res.error_code, res.detail)
      if (!res.data) throw new Error('no data')
      return res.data
    },
    onSuccess: (data, { movement_id }) => {
      invalidate(movement_id)
      radioInfo(data.joined === 'post'
        ? `Vos troupes font halte en ${formatCoordinates(data.coordinates)}.`
        : `Vos troupes rejoignent la garnison en ${formatCoordinates(data.coordinates)}.`)
    },
    onError: radioDetailedError,
  })
}

/** « Modifier » (slice 068 §5): same troops and cargo, a new destination or order from the current cell. */
export const useRedirectMovement = () => {
  const { token } = useAuth()
  const invalidate = useInvalidateControl()
  return useMutation({
    mutationFn: async (params: {
      movement_id: string
      destination?: Coordinates
      action?: MovementAction
      combat_strategy?: CombatStrategy
      site_stance?: Stance
      target_movement_id?: string
    }) => {
      if (!token) throw new Error('no token')
      const res = await client.troop.redirectMovement(token, params)
      if (isError(res)) throw new DetailedError(res.error_code, res.detail)
      if (!res.data) throw new Error('no data')
      return res.data
    },
    onSuccess: (_data, { movement_id }) => {
      invalidate(movement_id)
      radioInfo('Nouvel ordre transmis : vos troupes se regroupent puis repartent.')
    },
    onError: radioDetailedError,
  })
}
