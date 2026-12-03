import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { radioError, radioInfo } from '#ui/radio/store'
import type { GenericResponse, GuildCode } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { translateError } from '#helpers/error-translations'
import { useAuth } from '#auth/context'
import { setGuildArtFaction } from '#guild/art'
import { formatInteger } from '#helpers/number'

/** Query keys of slice 056. */
const guildKeys = {
  all: [ 'guild' ] as const,
  overview: [ 'guild', 'overview' ] as const,
  board: (guild_code: GuildCode) => [ 'guild', 'board', guild_code ] as const,
  admin: [ 'guild', 'admin' ] as const,
}

const MINUTE_MS = 60_000

const unwrap = <T>(res: GenericResponse<T>): T => {
  if (isError(res)) throw new Error(res.error_code)
  if (!res.data) throw new Error('no data')
  return res.data
}

/** `GET /guild`: the catalogue in the viewer's faction names and the viewer's guild state. */
export const useGuildOverview = () => {
  const { token } = useAuth()
  return useQuery({
    queryKey: guildKeys.overview,
    queryFn: async () => {
      if (!token) throw new Error('no token')
      const overview = unwrap(await client.guild.overview(token))
      // Guild exclusive pictures follow the viewer's faction, like their names (#guild/art).
      setGuildArtFaction(overview.faction_code)
      return overview
    },
    enabled: !!token,
    staleTime: MINUTE_MS,
  })
}

/** `GET /guild/board/:guild_code`. */
export const useGuildBoard = (guild_code: GuildCode | null) => {
  const { token } = useAuth()
  return useQuery({
    queryKey: guildKeys.board(guild_code ?? ('' as GuildCode)),
    queryFn: async () => {
      if (!token || !guild_code) throw new Error('no token')
      return unwrap(await client.guild.board(token, { guild_code }))
    },
    enabled: !!token && !!guild_code,
    staleTime: 30_000,
  })
}

/** Every guild view, and what a guild action changes elsewhere (stocks, catalogues, reports). */
export const invalidateGuild = (queryClient: QueryClient): void => {
  void queryClient.invalidateQueries({ queryKey: guildKeys.all })
}

const invalidateGame = (queryClient: QueryClient): void => {
  invalidateGuild(queryClient)
  void queryClient.invalidateQueries({ queryKey: [ 'city' ] })
  void queryClient.invalidateQueries({ queryKey: [ 'building' ] })
  void queryClient.invalidateQueries({ queryKey: [ 'technology' ] })
  void queryClient.invalidateQueries({ queryKey: [ 'troop' ] })
  void queryClient.invalidateQueries({ queryKey: [ 'defense' ] })
}

const useGuildMutation = <TInput, TOutput>(
  run: (token: string, input: TInput) => Promise<GenericResponse<TOutput>>,
  success?: string | ((output: TOutput) => string)
) => {
  const { token } = useAuth()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: TInput) => {
      if (!token) throw new Error('no token')
      return unwrap(await run(token, input))
    },
    onSuccess: (output: TOutput) => {
      invalidateGame(queryClient)
      if (success) radioInfo(typeof success === 'string' ? success : success(output))
    },
    onError: (err: Error) => radioError(translateError(err.message)),
  })
}

export const useJoinGuild = () => useGuildMutation(
  (token, guild_code: GuildCode) => client.guild.join(token, { guild_code }),
  'Bienvenue dans la guilde'
)

export const useLeaveGuild = () => useGuildMutation((token, _: void) => client.guild.leave(token), 'Vous avez quitté la guilde')

export const useBuyGuildBoost = () => useGuildMutation(
  (token, input: { steps: number, city_id: string }) => client.guild.boost(token, input),
  'Élan renforcé'
)

export const usePostGuildJob = () => useGuildMutation(
  (token, input: Parameters<typeof client.guild.post>[1]) => client.guild.post(token, input),
  'Commande publiée'
)

export const useTakeGuildJob = () => useGuildMutation(
  (token, input: { job_id: string, city_id?: string }) => client.guild.take(token, input),
  'Commande prise : l’échéance court'
)

export const useAbandonGuildJob = () => useGuildMutation(
  (token, job_id: string) => client.guild.abandon(token, { job_id }),
  'Commande rendue'
)

export const useCancelGuildJob = () => useGuildMutation(
  (token, job_id: string) => client.guild.cancel(token, { job_id }),
  'Commande annulée, dépôt remboursé'
)

export const useDeliverGuildJob = () => useGuildMutation(
  (token, job_id: string) => client.guild.deliver(token, { job_id }),
  'Commande livrée'
)

export const useConvertInHouse = () => useGuildMutation(
  (token, input: Parameters<typeof client.guild.convert>[1]) => client.guild.convert(token, input),
  output => `Conversion faite : ${formatInteger(output.received ?? 0)} reçus`
)

export const useRaiseBuilding = () => useGuildMutation(
  (token, input: Parameters<typeof client.guild.raise>[1]) => client.guild.raise(token, input),
  'Bâtiment surélevé'
)

export const useLayRoad = () => useGuildMutation(
  (token, input: Parameters<typeof client.guild.road>[1]) => client.guild.road(token, input),
  'Route tracée'
)

export const useMapperReveal = () => useGuildMutation(
  (token, input: { city_id: string }) => client.guild.mapper(token, input),
  output => `${output.revealed ?? 0} site(s) révélé(s)`
)
