import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CombatStrategy, Coordinates, TroopCode } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { translateError } from '#helpers/error-translations'
import { useAuth } from '#auth/context'
import { radioError, radioInfo } from '#ui/radio/store'
import { troopKeys } from '#troop/hooks'
import { mapKeys } from '#map/hooks'
import { activityKeys } from '#location/activity-hooks'

/** The player's field posts (slices 064 / 068): reconnaissances, halts, ambushes and interceptions waiting. */
export const postKeys = {
  list: [ 'troop', 'posts' ] as const,
}

export const usePosts = () => {
  const { token } = useAuth()
  return useQuery({
    queryKey: postKeys.list,
    queryFn: async () => {
      if (!token) throw new Error('no token')
      const res = await client.troop.listPosts(token)
      if (isError(res)) throw new Error(res.error_code)
      if (!res.data) throw new Error('no data')
      return res.data.posts
    },
    enabled: !!token,
  })
}

/** A post action moves troops and frees or takes a movement slot: everything that shows them is refreshed. */
const useInvalidatePosts = () => {
  const queryClient = useQueryClient()
  return () => {
    queryClient.invalidateQueries({ queryKey: postKeys.list })
    queryClient.invalidateQueries({ queryKey: troopKeys.movements })
    queryClient.invalidateQueries({ queryKey: troopKeys.movementCapacity })
    queryClient.invalidateQueries({ queryKey: mapKeys.exploration })
    queryClient.invalidateQueries({ queryKey: activityKeys.all })
  }
}

/** « Avancer vers… »: an explore from the post's cell, the whole stack unless troops are given. */
export const useAdvancePost = () => {
  const { token } = useAuth()
  const invalidate = useInvalidatePosts()
  return useMutation({
    mutationFn: async ({ post_id, destination, troops }: { post_id: string, destination: Coordinates, troops?: { code: TroopCode, count: number }[] }) => {
      if (!token) throw new Error('no token')
      const res = await client.troop.advancePost(token, { post_id, destination, troops })
      if (isError(res)) throw new Error(res.error_code)
      return res.data?.movement_id ?? null
    },
    onSuccess: () => {
      invalidate()
      radioInfo('Vos éclaireurs reprennent leur marche.')
    },
    onError: (err: Error) => radioError(translateError(err.message)),
  })
}

/** « Rentrer »: home to the chosen city or outpost, the nearest one by default. */
export const useReturnPost = () => {
  const { token } = useAuth()
  const invalidate = useInvalidatePosts()
  return useMutation({
    mutationFn: async ({ post_id, location_id }: { post_id: string, location_id?: string }) => {
      if (!token) throw new Error('no token')
      const res = await client.troop.returnPost(token, { post_id, location_id })
      if (isError(res)) throw new Error(res.error_code)
      return res.data?.movement_id ?? null
    },
    onSuccess: () => {
      invalidate()
      radioInfo('Vos troupes quittent la case et rentrent.')
    },
    onError: (err: Error) => radioError(translateError(err.message)),
  })
}

/** « Prolonger »: the troops stay 24 h more from now. */
export const useExtendPost = () => {
  const { token } = useAuth()
  const invalidate = useInvalidatePosts()
  return useMutation({
    mutationFn: async ({ post_id }: { post_id: string }) => {
      if (!token) throw new Error('no token')
      const res = await client.troop.extendPost(token, { post_id })
      if (isError(res)) throw new Error(res.error_code)
      return res.data?.post ?? null
    },
    onSuccess: () => {
      invalidate()
      radioInfo('Vos troupes tiennent la case un jour de plus.')
    },
    onError: (err: Error) => radioError(translateError(err.message)),
  })
}

/** « Reprendre » (slice 068 §4.3): the halted order again, from the post's cell. */
export const useResumePost = () => {
  const { token } = useAuth()
  const invalidate = useInvalidatePosts()
  return useMutation({
    mutationFn: async ({ post_id }: { post_id: string }) => {
      if (!token) throw new Error('no token')
      const res = await client.troop.resumePost(token, { post_id })
      if (isError(res)) throw new Error(res.error_code)
      return res.data?.movement_id ?? null
    },
    onSuccess: () => {
      invalidate()
      radioInfo('Vos troupes reprennent leur ordre.')
    },
    onError: (err: Error) => radioError(translateError(err.message)),
  })
}

/** « Embuscade » on or off (slice 068 §7.1). */
export const useSetPostAmbush = () => {
  const { token } = useAuth()
  const invalidate = useInvalidatePosts()
  return useMutation({
    mutationFn: async ({ post_id, enabled, combat_strategy }: { post_id: string, enabled: boolean, combat_strategy?: CombatStrategy }) => {
      if (!token) throw new Error('no token')
      const res = await client.troop.setPostAmbush(token, { post_id, enabled, combat_strategy })
      if (isError(res)) throw new Error(res.error_code)
      return res.data?.post ?? null
    },
    onSuccess: post => {
      invalidate()
      radioInfo(post?.stance === 'ambush'
        ? 'Vos troupes se cachent et guettent la case.'
        : 'Vos troupes lèvent l\'embuscade et tiennent la case.')
    },
    onError: (err: Error) => radioError(translateError(err.message)),
  })
}
