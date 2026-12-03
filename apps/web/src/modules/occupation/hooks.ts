import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import type {
  CombatStrategy,
  Coordinates,
  GenericResponse,
  OccupationPolicy,
  TroopCode,
} from '@eoneom/api-client'

import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { translateError } from '#helpers/error-translations'
import { useAuth } from '#auth/context'
import { radioError, radioInfo } from '#ui/radio/store'

/** Query keys of slice 070. */
const occupationKeys = {
  all: [ 'occupation' ] as const,
  list: [ 'occupation', 'list' ] as const,
}

const unwrap = <T>(res: GenericResponse<T>): T => {
  if (isError(res)) throw new Error(res.error_code)
  if (!res.data) throw new Error('no data')
  return res.data
}

/** `GET /occupation`: the player's occupations, as occupier and as owner. */
export const useOccupations = () => {
  const { token } = useAuth()
  return useQuery({
    queryKey: occupationKeys.list,
    queryFn: async () => {
      if (!token) throw new Error('no token')
      return unwrap(await client.occupation.list(token)).occupations
    },
    enabled: !!token,
    staleTime: 30_000,
    refetchInterval: 60_000,
  })
}

/** What an occupation change touches: the occupations, the places' reads, the troops and the movements. */
export const invalidateOccupations = (queryClient: QueryClient): void => {
  void queryClient.invalidateQueries({ queryKey: occupationKeys.all })
  void queryClient.invalidateQueries({ queryKey: [ 'city' ] })
  void queryClient.invalidateQueries({ queryKey: [ 'outpost' ] })
  void queryClient.invalidateQueries({ queryKey: [ 'movements' ] })
  void queryClient.invalidateQueries({ queryKey: [ 'troops' ] })
}

const useOccupationMutation = <TInput, TOutput>(
  run: (token: string, input: TInput) => Promise<GenericResponse<TOutput>>,
  success: string
) => {
  const { token } = useAuth()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: TInput) => {
      if (!token) throw new Error('no token')
      return unwrap(await run(token, input))
    },
    onSuccess: () => {
      invalidateOccupations(queryClient)
      radioInfo(success)
    },
    onError: (err: Error) => radioError(translateError(err.message), 'info'),
  })
}

export const useSetOccupationPolicy = () => useOccupationMutation(
  (token, input: { occupation_id: string, policy: OccupationPolicy }) => client.occupation.setPolicy(token, input),
  'Politique de tribut modifiée'
)

export const useSetOccupationStrategy = () => useOccupationMutation(
  (token, input: { occupation_id: string, combat_strategy: CombatStrategy }) => client.occupation.setStrategy(token, input),
  'Stratégie de la garnison modifiée'
)

export const useHaulTribute = () => useOccupationMutation(
  (token, input: { occupation_id: string, troops: { code: TroopCode, count: number }[], destination: Coordinates }) => client.occupation.haul(token, input),
  'Convoi de tribut en route'
)

export const useWithdrawOccupation = () => useOccupationMutation(
  (token, input: { occupation_id: string }) => client.occupation.withdraw(token, input),
  'Occupation levée : la garnison rentre'
)

export const useLaunchRevolt = () => useOccupationMutation(
  (token, input: { occupation_id: string, combat_strategy: CombatStrategy }) => client.occupation.revolt(token, input),
  'La population se soulève'
)
