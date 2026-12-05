import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { radioError } from '#ui/radio/store'
import { TechnologyCode, TechnologyListDataResponse } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { translateError } from '#helpers/error-translations'
import { useAuth } from '#auth/context'
import { cityKeys } from '#city/hooks'
import { activityKeys } from '#location/activity-hooks'
import { triggerFxBurst } from '#ui/fx'
import { useQueueReorderMutation } from '#hook/queue-reorder'
import { applyOrder, rechainSchedule } from '#ui/queue-reorder'

export const technologyKeys = {
  all: [ 'technologies' ] as const,
  /** With a city (slice 043): entries carry `research_cost` priced with its research lab. */
  list: (cityId?: string) => (cityId ? [ 'technologies', cityId ] as const : [ 'technologies' ] as const),
  detail: (cityId: string, code: TechnologyCode) => [ 'technology', cityId, code ] as const,
}

/** `GET /technology[?city_id=]`; invalidating `technologyKeys.all` refreshes every variant. */
export const useListTechnologies = ({ cityId }: { cityId?: string } = {}) => {
  const { token } = useAuth()

  return useQuery({
    queryKey: technologyKeys.list(cityId),
    queryFn: async () => {
      if (!token) throw new Error('no token')
      const res = await client.technology.list(token, { city_id: cityId })
      if (isError(res)) throw new Error(res.error_code)
      if (!res.data) throw new Error('empty response')
      return res.data
    },
    enabled: !!token,
  })
}

export const useGetTechnology = (
  cityId: string,
  code: TechnologyCode | null | undefined
) => {
  const { token } = useAuth()

  return useQuery({
    queryKey: technologyKeys.detail(cityId, code ?? ('' as TechnologyCode)),
    queryFn: async () => {
      if (!token || !code) throw new Error('no token or code')
      const res = await client.technology.get(token, { city_id: cityId, technology_code: code })
      if (isError(res)) throw new Error(res.error_code)
      if (!res.data) throw new Error('no data')
      return res.data
    },
    enabled: !!token && !!cityId && !!code,
  })
}

export const useResearchTechnology = (cityId: string) => {
  const { token } = useAuth()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (code: TechnologyCode) => {
      if (!token) throw new Error('no token')
      const res = await client.technology.research(token, { city_id: cityId, technology_code: code })
      if (isError(res)) throw new Error(res.error_code)
      return code
    },
    onSuccess: (code) => {
      queryClient.invalidateQueries({ queryKey: technologyKeys.all })
      queryClient.invalidateQueries({ queryKey: technologyKeys.detail(cityId, code) })
      queryClient.invalidateQueries({ queryKey: cityKeys.detail(cityId) })
      queryClient.invalidateQueries({ queryKey: activityKeys.all })
      triggerFxBurst()
    },
    onError: (err: Error) => radioError(translateError(err.message)),
  })
}

export const useCancelTechnology = () => {
  const { token } = useAuth()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async () => {
      if (!token) throw new Error('no token')
      const res = await client.technology.cancel(token)
      if (isError(res)) throw new Error(res.error_code)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: technologyKeys.all })
      queryClient.invalidateQueries({ queryKey: cityKeys.all })
    },
    onError: (err: Error) => radioError(translateError(err.message)),
  })
}

export const useCancelQueuedTechnologyResearch = () => {
  const { token } = useAuth()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (queue_item_id: string) => {
      if (!token) throw new Error('no token')
      const res = await client.technology.cancelQueued(token, { queue_item_id })
      if (isError(res)) throw new Error(res.error_code)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: technologyKeys.all })
    },
    onError: (err: Error) => radioError(translateError(err.message)),
  })
}

/** Waiting researches in a new order (slice 008 « Reordering »): the queue is player-wide, every cached list follows. */
export const useReorderTechnologyQueue = () => useQueueReorderMutation<TechnologyListDataResponse>({
  queryKey: technologyKeys.all,
  scope: 'technology-queue',
  send: (token, queue_item_ids) => client.technology.reorderQueue(token, { queue_item_ids }),
  apply: (data, queue_item_ids) => (data.research_queue
    ? {
      ...data,
      research_queue: rechainSchedule(applyOrder(data.research_queue, queue_item_ids))
    }
    : data),
})
