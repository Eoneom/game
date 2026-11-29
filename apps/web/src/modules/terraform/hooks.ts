import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import type {
  GenericResponse,
  TerraformCityStartRequest,
  TerraformOutpostOrderRequest,
} from '@eoneom/api-client'

import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { translateError } from '#helpers/error-translations'
import { useAuth } from '#auth/context'
import { mapKeys } from '#map/hooks'
import { radioError, radioInfo } from '#ui/radio/store'

/** Query keys of slice 060. */
export const terraformKeys = {
  all: [ 'terraform' ] as const,
  city: (city_id: string) => [ 'terraform', 'city', city_id ] as const,
  outpost: (outpost_id: string) => [ 'terraform', 'outpost', outpost_id ] as const,
}

const unwrap = <T>(res: GenericResponse<T>): T => {
  if (isError(res)) throw new Error(res.error_code)
  if (!res.data) throw new Error('no data')
  return res.data
}

/** What a terraforming change touches: its views, stocks and production, movements and garrisons, the map. */
export const invalidateTerraform = (queryClient: QueryClient): void => {
  void queryClient.invalidateQueries({ queryKey: terraformKeys.all })
  void queryClient.invalidateQueries({ queryKey: [ 'city' ] })
  void queryClient.invalidateQueries({ queryKey: [ 'outpost' ] })
  void queryClient.invalidateQueries({ queryKey: [ 'movements' ] })
  void queryClient.invalidateQueries({ queryKey: [ 'troops' ] })
  void queryClient.invalidateQueries({ queryKey: mapKeys.exploration })
}

/** `GET /city/:city_id/terraform`: tracks, tiers and the running project. */
export const useCityTerraform = (cityId: string) => {
  const { token } = useAuth()
  return useQuery({
    queryKey: terraformKeys.city(cityId),
    queryFn: async () => {
      if (!token) throw new Error('no token')
      return unwrap(await client.terraform.getCity(token, { city_id: cityId }))
    },
    enabled: !!token && !!cityId,
    staleTime: 10_000,
  })
}

/** `GET /outpost/:outpost_id/terraform`: plastic and mushroom, tiers, the order and the source cities. */
export const useOutpostTerraform = (outpostId: string) => {
  const { token } = useAuth()
  return useQuery({
    queryKey: terraformKeys.outpost(outpostId),
    queryFn: async () => {
      if (!token) throw new Error('no token')
      return unwrap(await client.terraform.getOutpost(token, { outpost_id: outpostId }))
    },
    enabled: !!token && !!outpostId,
    staleTime: 10_000,
  })
}

const useTerraformMutation = <TInput, TOutput>(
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
      invalidateTerraform(queryClient)
      radioInfo(success)
    },
    onError: (err: Error) => radioError(translateError(err.message), 'info'),
  })
}

export const useStartCityTerraform = () => useTerraformMutation(
  (token, input: TerraformCityStartRequest) => client.terraform.startCity(token, input),
  'Chantier de terraformation lancé'
)

export const useCancelCityTerraform = () => useTerraformMutation(
  (token, city_id: string) => client.terraform.cancelCity(token, { city_id }),
  'Chantier annulé : 80 % du coût remboursé'
)

export const useOrderOutpostTerraform = () => useTerraformMutation(
  (token, input: TerraformOutpostOrderRequest) => client.terraform.orderOutpost(token, input),
  'Convoi d’aménagement parti'
)

export const useCancelOutpostTerraform = () => useTerraformMutation(
  (token, outpost_id: string) => client.terraform.cancelOutpost(token, { outpost_id }),
  'Aménagement annulé'
)

export const useResumeOutpostTerraform = () => useTerraformMutation(
  (token, outpost_id: string) => client.terraform.resumeOutpost(token, { outpost_id }),
  'Aménagement repris'
)
