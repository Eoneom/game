import { QueryKey, useMutation, useQueryClient } from '@tanstack/react-query'
import { GenericResponse } from '@eoneom/api-client'

import { useAuth } from '#auth/context'
import { isError } from '#helpers/assertion'
import { translateError } from '#helpers/error-translations'
import { radioError } from '#ui/radio/store'

interface Params<TData> {
  /** Every cached query under this key holding the queue gets the new order at once (a prefix is fine). */
  queryKey: QueryKey
  /** Serialises the reorders of one queue so they reach the server in the order they were made. */
  scope: string
  send: (token: string, queue_item_ids: string[]) => Promise<GenericResponse<unknown>>
  /** The cached data with its waiting rows in the order of `queue_item_ids` (return it unchanged when it has none). */
  apply: (data: TData, queue_item_ids: string[]) => TData
}

/**
 * Sends a new order for a waiting queue with an optimistic update: the cache shows the new order at once, goes back
 * to the previous one if the server refuses (the refusal goes to the radio), and is refetched either way.
 */
export const useQueueReorderMutation = <TData>({ queryKey, scope, send, apply }: Params<TData>) => {
  const { token } = useAuth()
  const queryClient = useQueryClient()

  return useMutation({
    scope: { id: scope },
    mutationFn: async (queue_item_ids: string[]) => {
      if (!token) throw new Error('no token')
      const res = await send(token, queue_item_ids)
      if (isError(res)) throw new Error(res.error_code)
    },
    onMutate: async (queue_item_ids: string[]) => {
      await queryClient.cancelQueries({ queryKey })
      const previous = queryClient.getQueriesData<TData>({ queryKey })
      queryClient.setQueriesData<TData>({ queryKey }, data => (data ? apply(data, queue_item_ids) : data))
      return { previous }
    },
    onError: (err: Error, _ids, context) => {
      for (const [ key, data ] of context?.previous ?? []) {
        queryClient.setQueryData(key, data)
      }
      radioError(translateError(err.message))
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  })
}
