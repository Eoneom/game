import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import type { GenericResponse, RouteDefinitionRequest, RouteItem } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { translateError } from '#helpers/error-translations'
import { useAuth } from '#auth/context'
import { radioError, radioInfo } from '#ui/radio/store'

/** Query keys of slice 061. */
export const routeKeys = {
  all: [ 'route' ] as const,
  list: [ 'route', 'list' ] as const,
}

const unwrap = <T>(res: GenericResponse<T>): T => {
  if (isError(res)) throw new Error(res.error_code)
  if (!res.data) throw new Error('no data')
  return res.data
}

/** `GET /route`: the player's routes with state, next departure and history. */
export const useListRoutes = ({ refetchInterval }: { refetchInterval?: number } = {}) => {
  const { token } = useAuth()
  return useQuery({
    queryKey: routeKeys.list,
    queryFn: async () => {
      if (!token) throw new Error('no token')
      return unwrap(await client.route.list(token)).routes
    },
    enabled: !!token,
    staleTime: 10_000,
    refetchInterval,
  })
}

/** What a route change touches: the routes, the movements (trips) and the garrisons (reserved carriers). */
export const invalidateRoutes = (queryClient: QueryClient): void => {
  void queryClient.invalidateQueries({ queryKey: routeKeys.all })
  void queryClient.invalidateQueries({ queryKey: [ 'movements' ] })
  void queryClient.invalidateQueries({ queryKey: [ 'troops' ] })
}

const useRouteMutation = <TInput, TOutput>(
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
      invalidateRoutes(queryClient)
      radioInfo(success)
    },
    onError: (err: Error) => radioError(translateError(err.message), 'info'),
  })
}

export const useCreateRoute = () => useRouteMutation<RouteDefinitionRequest, { route: RouteItem }>(
  (token, input) => client.route.create(token, input),
  'Route créée : premier départ au prochain contrôle'
)

export const useUpdateRoute = () => useRouteMutation<RouteDefinitionRequest & { route_id: string }, { route: RouteItem }>(
  (token, input) => client.route.update(token, input),
  'Route modifiée'
)

export const usePauseRoute = () => useRouteMutation<string, { route: RouteItem }>(
  (token, route_id) => client.route.pause(token, { route_id }),
  'Route en pause'
)

export const useResumeRoute = () => useRouteMutation<string, { route: RouteItem }>(
  (token, route_id) => client.route.resume(token, { route_id }),
  'Route reprise'
)

export const useDeleteRoute = () => useRouteMutation<string, { route_id: string }>(
  (token, route_id) => client.route.delete(token, { route_id }),
  'Route supprimée : ses transporteurs sont libérés'
)

/** `PUT /alliance/route-refusals`: players whose routes the viewer refuses. */
export const useSetRouteRefusals = () => {
  const { token } = useAuth()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (refused_player_ids: string[]) => {
      if (!token) throw new Error('no token')
      return unwrap(await client.route.setRefusals(token, { refused_player_ids })).refused_player_ids
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [ 'alliance' ] })
      radioInfo('Réglage des routes enregistré')
    },
    onError: (err: Error) => radioError(translateError(err.message), 'info'),
  })
}
