import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { radioError } from '#ui/radio/store'
import type { Coordinates, GenericResponse, JournalDataResponse, WorldSite } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { translateError } from '#helpers/error-translations'
import { useAuth } from '#auth/context'
import { invalidateMovementDetails, troopKeys } from '#troop/hooks'

/** Query keys of slice 049: sites, site events and the Journal. */
export const expeditionKeys = {
  sites: [ 'world', 'sites' ] as const,
  pending: [ 'expedition', 'pending' ] as const,
  event: (id: string) => [ 'expedition', 'event', id ] as const,
  journal: [ 'journal' ] as const,
  fragment: (id: string) => [ 'journal', 'fragment', id ] as const,
}

const MINUTE_MS = 60_000

const unwrap = <T>(res: GenericResponse<T>): T => {
  if (isError(res)) throw new Error(res.error_code)
  if (!res.data) throw new Error('no data')
  return res.data
}

const keyOf = ({ x, y }: Coordinates): string => `${x}:${y}`

/** `GET /world/sites`: every site visible to the viewer, keyed `x:y` (private sites win over public ones). */
export const useWorldSites = () => {
  const { token } = useAuth()
  return useQuery({
    queryKey: expeditionKeys.sites,
    queryFn: async () => {
      if (!token) throw new Error('no token')
      return unwrap(await client.world.getSites(token))
    },
    select: (data): Map<string, WorldSite> => {
      const map = new Map<string, WorldSite>()
      for (const site of data.sites) {
        const existing = map.get(keyOf(site.coordinates))
        if (!existing || existing.kind === 'public') map.set(keyOf(site.coordinates), site)
      }
      return map
    },
    enabled: !!token,
    staleTime: MINUTE_MS,
  })
}

export const siteAt = (sites: Map<string, WorldSite> | undefined, coordinates: Coordinates | null | undefined): WorldSite | undefined =>
  coordinates ? sites?.get(keyOf(coordinates)) : undefined

export const useExpeditionEvent = (siteEventId: string | undefined) => {
  const { token } = useAuth()
  return useQuery({
    queryKey: expeditionKeys.event(siteEventId ?? ''),
    queryFn: async () => {
      if (!token || !siteEventId) throw new Error('no token')
      return unwrap(await client.expedition.get(token, siteEventId))
    },
    enabled: !!token && !!siteEventId,
    retry: false,
  })
}

/** `POST /expedition/event/:id/choose`: the dialog shows the result the server answers. */
export const useChooseExpeditionChoice = (siteEventId: string) => {
  const { token } = useAuth()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (choice_id: string) => {
      if (!token) throw new Error('no token')
      return unwrap(await client.expedition.choose(token, { site_event_id: siteEventId, choice_id }))
    },
    onSuccess: view => {
      queryClient.setQueryData(expeditionKeys.event(siteEventId), view)
      queryClient.invalidateQueries({ queryKey: expeditionKeys.pending })
      queryClient.invalidateQueries({ queryKey: expeditionKeys.sites })
      queryClient.invalidateQueries({ queryKey: expeditionKeys.journal })
      queryClient.invalidateQueries({ queryKey: troopKeys.movements })
      invalidateMovementDetails(queryClient)
    },
    onError: (error: Error) => {
      radioError(translateError(error.message))
    },
  })
}

/** `GET /journal`: arcs, owned fragments, unread count (nav badge). */
export const useJournal = () => {
  const { token } = useAuth()
  return useQuery({
    queryKey: expeditionKeys.journal,
    queryFn: async () => {
      if (!token) throw new Error('no token')
      return unwrap(await client.journal.overview(token))
    },
    enabled: !!token,
    staleTime: MINUTE_MS,
  })
}

/** `GET /journal/fragment/:id`: reading marks it read, so the Journal is refreshed. */
export const useJournalFragment = (fragmentId: string | undefined) => {
  const { token } = useAuth()
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: expeditionKeys.fragment(fragmentId ?? ''),
    queryFn: async () => {
      if (!token || !fragmentId) throw new Error('no token')
      const fragment = unwrap(await client.journal.fragment(token, fragmentId))
      void queryClient.invalidateQueries({ queryKey: expeditionKeys.journal, exact: true })
      return fragment
    },
    enabled: !!token && !!fragmentId,
    retry: false,
    staleTime: Infinity,
  })
}

/** `POST /journal/opened` (slice 059): the opening page « Le carnet » was shown; the cached Journal is marked opened. */
export const useMarkJournalOpened = () => {
  const { token } = useAuth()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      if (!token) throw new Error('no token')
      return unwrap(await client.journal.opened(token))
    },
    onSuccess: () => {
      queryClient.setQueryData<JournalDataResponse>(expeditionKeys.journal, journal => journal ? { ...journal, opened: true } : journal)
    },
  })
}
