import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { radioError } from '#ui/radio/store'
import type { AchievementCode, GenericResponse } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { translateError } from '#helpers/error-translations'
import { useAuth } from '#auth/context'
import { cityKeys, useListCities } from '#city/hooks'
import { useOptionalLocation } from '#location/context'
import { playerKeys } from '#player/hooks'

/**
 * The city of the objective links and of the default claim (slice 078): the current city, else the oldest one
 * (`GET /city` lists the oldest claim first), else `null`.
 */
export const useObjectiveCity = (): string | null => {
  const location = useOptionalLocation()
  const { data } = useListCities()
  return location?.cityId ?? data?.cities[0]?.id ?? null
}

export const objectiveKeys = {
  all: [ 'objective' ] as const,
  overview: [ 'objective', 'overview' ] as const,
  achievements: [ 'objective', 'achievement' ] as const,
}

const unwrap = <T>(res: GenericResponse<T>): T => {
  if (isError(res)) throw new Error(res.error_code)
  if (!res.data) throw new Error('no data')
  return res.data
}

/** `GET /objective` (slice 052): the server evaluates before answering; refreshed by `objective:updated`. */
export const useObjectiveOverview = () => {
  const { token } = useAuth()

  return useQuery({
    queryKey: objectiveKeys.overview,
    queryFn: async () => {
      if (!token) throw new Error('empty token')
      return unwrap(await client.objective.overview(token))
    },
    enabled: !!token,
  })
}

/** `GET /objective/achievement`: the owner's achievements, private ones included. */
export const useOwnAchievements = () => {
  const { token } = useAuth()

  return useQuery({
    queryKey: objectiveKeys.achievements,
    queryFn: async () => {
      if (!token) throw new Error('empty token')
      return unwrap(await client.objective.ownAchievements(token))
    },
    enabled: !!token,
  })
}

const useObjectiveMutation = <TInput, TOutput>(
  run: (token: string, input: TInput) => Promise<GenericResponse<TOutput>>,
  onSuccess?: (output: TOutput) => void
) => {
  const { token } = useAuth()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: TInput) => {
      if (!token) throw new Error('empty token')
      return unwrap(await run(token, input))
    },
    onSuccess: (output: TOutput) => {
      queryClient.invalidateQueries({ queryKey: objectiveKeys.all })
      // A claimed or skipped Guide step can reveal a dock entry (slice 066).
      queryClient.invalidateQueries({ queryKey: [ 'onboarding' ] })
      onSuccess?.(output)
    },
    onError: (err: Error) => radioError(translateError(err.message)),
  })
}

/** Claims one objective into a city (credited without warehouse cap). */
export const useClaimObjective = () => {
  const queryClient = useQueryClient()
  return useObjectiveMutation(
    (token, input: { objective_id: string, city_id: string }) => client.objective.claim(token, input),
    () => {
      queryClient.invalidateQueries({ queryKey: cityKeys.all })
      queryClient.invalidateQueries({ queryKey: [ 'city' ] })
    }
  )
}

/** « Tout récupérer »: every completed task and event reward. */
export const useClaimAllObjectives = () => {
  const queryClient = useQueryClient()
  return useObjectiveMutation(
    (token, input: { city_id: string }) => client.objective.claimAll(token, input),
    () => {
      queryClient.invalidateQueries({ queryKey: cityKeys.all })
      queryClient.invalidateQueries({ queryKey: [ 'city' ] })
    }
  )
}

export const useSkipObjective = () => useObjectiveMutation(
  (token, objective_id: string) => client.objective.skip(token, { objective_id })
)

export const useRerollTask = () => useObjectiveMutation(
  (token, objective_id: string) => client.objective.reroll(token, { objective_id })
)

/** `PUT /player/title`: the profiles show it too (slice 054). */
export const useSetTitle = () => {
  const queryClient = useQueryClient()
  return useObjectiveMutation(
    (token, achievement_code: AchievementCode | null) => client.objective.setTitle(token, { achievement_code }),
    () => {
      queryClient.invalidateQueries({ queryKey: playerKeys.profiles })
    }
  )
}
