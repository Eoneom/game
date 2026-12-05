import { useQuery } from '@tanstack/react-query'

import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { useAuth } from '#auth/context'

export const playerKeys = {
  profiles: [ 'player', 'profile' ] as const,
  profile: (playerId: string) => [ 'player', 'profile', playerId ] as const,
}

/** Ranks change hourly and the battle record at each battle: a minute is fresh enough (slice 054). */
const PROFILE_STALE_TIME_MS = 60_000

/** Public profile of a Player (slice 054). */
export const usePlayerProfile = (playerId: string) => {
  const { token } = useAuth()

  return useQuery({
    queryKey: playerKeys.profile(playerId),
    queryFn: async () => {
      if (!token) throw new Error('empty token')
      const res = await client.player.getProfile(token, { player_id: playerId })
      if (isError(res)) throw new Error(res.error_code)
      if (!res.data) throw new Error('no data')
      return res.data
    },
    enabled: !!token && !!playerId,
    staleTime: PROFILE_STALE_TIME_MS,
    retry: false,
  })
}
