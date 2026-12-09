import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TroopCode, TroopDisbandRequest } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { translateError } from '#helpers/error-translations'
import { useAuth } from '#auth/context'
import { cityKeys } from '#city/hooks'
import { outpostKeys } from '#outpost/hooks'
import { radioError, radioInfo } from '#ui/radio/store'

/** Under `troops`, so every troop invalidation (battles, movements) refreshes the upkeep too. */
export const upkeepKeys = {
  view: [ 'troops', 'upkeep' ] as const,
}

/** The Player's troop upkeep (slice 077 `GET /troop/upkeep`). */
export const useUpkeep = () => {
  const { token } = useAuth()

  return useQuery({
    queryKey: upkeepKeys.view,
    queryFn: async () => {
      if (!token) throw new Error('no token')
      const res = await client.troop.upkeep(token)
      if (isError(res)) throw new Error(res.error_code)
      if (!res.data) throw new Error('no data')
      return res.data
    },
    enabled: !!token,
    // Rates follow the troops and the production: a minute is fresh enough between the WebSocket updates.
    staleTime: 60_000,
  })
}

/** « Démobiliser »: free units of an own garrison are lost, with no refund (slice 077 §3.4). */
export const useDisbandTroops = (location: TroopDisbandRequest['location']) => {
  const { token } = useAuth()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ code, count }: { code: TroopCode, count: number }) => {
      if (!token) throw new Error('no token')
      const res = await client.troop.disband(token, { location, code, count })
      if (isError(res)) throw new Error(res.error_code)
      return res.data?.disbanded ?? 0
    },
    onSuccess: (disbanded) => {
      queryClient.invalidateQueries({ queryKey: [ 'troops' ] })
      queryClient.invalidateQueries({ queryKey: location.kind === 'city' ? cityKeys.detail(location.id) : outpostKeys.detail(location.id) })
      radioInfo(`${disbanded} unité${disbanded > 1 ? 's' : ''} démobilisée${disbanded > 1 ? 's' : ''}`)
    },
    onError: (err: Error) => radioError(translateError(err.message)),
  })
}
