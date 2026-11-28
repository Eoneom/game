import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { radioError, radioInfo } from '#ui/radio/store'
import type { Coordinates, GenericResponse, RelicCode } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { translateError } from '#helpers/error-translations'
import { useAuth } from '#auth/context'
import { cityKeys } from '#city/hooks'
import { mapKeys } from '#map/hooks'

/** Query keys of slice 050. */
const relicKeys = {
  all: [ 'relic' ] as const,
}

const MINUTE_MS = 60_000

const unwrap = <T>(res: GenericResponse<T>): T => {
  if (isError(res)) throw new Error(res.error_code)
  return res.data as T
}

/** What a relic change may move: the overview, city stocks and breakdowns, the map (revealed cells, new sites). */
export const invalidateRelicViews = (queryClient: QueryClient): void => {
  void queryClient.invalidateQueries({ queryKey: relicKeys.all })
  void queryClient.invalidateQueries({ queryKey: [ 'city' ] })
  void queryClient.invalidateQueries({ queryKey: cityKeys.all })
  void queryClient.invalidateQueries({ queryKey: [ 'world', 'sites' ] })
  void queryClient.invalidateQueries({ queryKey: mapKeys.exploration })
}

/** `GET /relic`: copies, catalogue, limits, cities with their Reliquaire, rules. */
export const useRelics = () => {
  const { token } = useAuth()
  return useQuery({
    queryKey: relicKeys.all,
    queryFn: async () => {
      if (!token) throw new Error('no token')
      return unwrap(await client.relic.overview(token))
    },
    enabled: !!token,
    staleTime: MINUTE_MS,
  })
}

const useRelicMutation = <TArgs, TResult>(run: (token: string, args: TArgs) => Promise<GenericResponse<TResult>>, success?: (result: TResult) => void) => {
  const { token } = useAuth()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (args: TArgs) => {
      if (!token) throw new Error('no token')
      return unwrap(await run(token, args))
    },
    onSuccess: result => {
      invalidateRelicViews(queryClient)
      success?.(result)
    },
    onError: (error: Error) => {
      radioError(translateError(error.message))
    },
  })
}

export const useRebuildRelic = () => useRelicMutation((token, args: { city_id: string, relic_code: RelicCode }) => client.relic.rebuild(token, args))

export const useCancelRelicRebuild = () => useRelicMutation((token, args: { city_id: string }) => client.relic.cancelRebuild(token, args))

export const useActivateRelic = () => useRelicMutation(
  (token, args: { copy_id: string, power_id: string, target?: Coordinates }) => client.relic.activate(token, args),
  result => {
    const outcome = result?.outcome
    if (!outcome) return
    radioInfo(outcome.revealed ? 'Le pouvoir se révèle en agissant.' : 'Pouvoir activé.')
  }
)

export const useStudyRelic = () => useRelicMutation((token, args: { copy_id: string, kind: 'study' | 'awaken' }) => client.relic.study(token, args))

export const useCancelRelicStudy = () => useRelicMutation((token, args: { copy_id: string }) => client.relic.cancelStudy(token, args))

export const useTransferRelic = () => useRelicMutation((token, args: { copy_id: string, city_id: string }) => client.relic.transfer(token, args))
