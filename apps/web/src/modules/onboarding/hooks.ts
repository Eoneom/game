import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { DockEntryCode, GenericResponse, OnboardingDataResponse, TutorialOutcome } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { useAuth } from '#auth/context'

/** Query key of slice 066: `GET /player/onboarding`. */
export const onboardingKeys = {
  all: [ 'onboarding' ] as const,
}

const unwrap = <T>(res: GenericResponse<T>): T => {
  if (isError(res)) throw new Error(res.error_code)
  if (!res.data) throw new Error('no data')
  return res.data
}

/**
 * `GET /player/onboarding` (slice 066): the player, their tutorial and their revealed dock entries. The server stores
 * new reveals on each call; refetched on the WebSocket events that can change a condition (`ws-listener.ts`).
 */
export const useOnboarding = () => {
  const { token } = useAuth()
  return useQuery({
    queryKey: onboardingKeys.all,
    queryFn: async () => {
      if (!token) throw new Error('no token')
      return unwrap(await client.onboarding.overview(token))
    },
    enabled: !!token,
    staleTime: 30_000,
  })
}

/** `POST /player/onboarding/seen`: the « Nouveau » tag goes away at once (optimistic), the server keeps the first time. */
export const useMarkDockSeen = () => {
  const { token } = useAuth()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (entry: DockEntryCode) => {
      if (!token) throw new Error('no token')
      return unwrap(await client.onboarding.seen(token, { entry }))
    },
    onMutate: (entry: DockEntryCode) => {
      queryClient.setQueryData<OnboardingDataResponse>(onboardingKeys.all, data => data ? {
        ...data,
        dock: data.dock.map(row => row.entry === entry ? { ...row, seen: true } : row),
      } : data)
    },
  })
}

/** `POST /player/onboarding/tutorial`: completed or skipped, once; a failure leaves the state `pending` on the server. */
export const useCloseTutorial = () => {
  const { token } = useAuth()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: { outcome: TutorialOutcome, step: number }) => {
      if (!token) throw new Error('no token')
      return unwrap(await client.onboarding.closeTutorial(token, input))
    },
    onSuccess: ({ tutorial }) => {
      queryClient.setQueryData<OnboardingDataResponse>(onboardingKeys.all, data => data ? { ...data, tutorial } : data)
    },
  })
}
