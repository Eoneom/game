import { useQuery, type QueryClient } from '@tanstack/react-query'
import type { GenericResponse, WorldEventView } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { useAuth } from '#auth/context'
import { eventCoversAt } from '#world-event/drift'

/** Query keys of slice 053. */
export const worldEventKeys = {
  all: [ 'world-event' ] as const,
  list: [ 'world-event', 'list' ] as const,
  horde: (id: string) => [ 'world-event', 'horde', id ] as const,
}

const MINUTE_MS = 60_000

const unwrap = <T>(res: GenericResponse<T>): T => {
  if (isError(res)) throw new Error(res.error_code)
  if (!res.data) throw new Error('no data')
  return res.data
}

/** `GET /world-event`: announced and active events (banner, map layer, page), then the recent ones. */
export const useWorldEvents = () => {
  const { token } = useAuth()
  return useQuery({
    queryKey: worldEventKeys.list,
    queryFn: async () => {
      if (!token) throw new Error('no token')
      return unwrap(await client.worldEvent.list(token))
    },
    enabled: !!token,
    staleTime: MINUTE_MS,
    refetchInterval: 5 * MINUTE_MS,
  })
}

/** `GET /world-event/:id/horde`: the viewer's cities, alliance cities, scores. */
export const useHordeDetail = (worldEventId: string | null) => {
  const { token } = useAuth()
  return useQuery({
    queryKey: worldEventKeys.horde(worldEventId ?? ''),
    queryFn: async () => {
      if (!token || !worldEventId) throw new Error('no token')
      return unwrap(await client.worldEvent.horde(token, { world_event_id: worldEventId }))
    },
    enabled: !!token && !!worldEventId,
    staleTime: MINUTE_MS,
  })
}

/** Every world event view (list, horde detail). */
export const invalidateWorldEvents = (queryClient: QueryClient): void => {
  void queryClient.invalidateQueries({ queryKey: worldEventKeys.all })
}

/** Active events of the list (banner, map, dashboard). */
export const activeEvents = (events: WorldEventView[] | undefined): WorldEventView[] =>
  (events ?? []).filter(event => event.status === 'active')

/** The active caravan at a cell, when one stands there. */
export const caravanAt = (events: WorldEventView[] | undefined, cell: { x: number, y: number } | null | undefined): WorldEventView | undefined =>
  cell ? activeEvents(events).find(event => event.code === 'merchant_caravan' && event.point?.x === cell.x && event.point?.y === cell.y) : undefined

/** Announced or active regions over the cell at `now`: a drifting cloud where it stands then (slice 071). */
export const regionEventsAt = (events: WorldEventView[] | undefined, cell: { x: number, y: number }, now: number): WorldEventView[] =>
  (events ?? []).filter(event => eventCoversAt(event, cell, now))
