import React from 'react'
import type { TroopPost } from '@eoneom/api-client'

import { cellTerrain } from '#map/relief'
import { useWorldTerrain } from '#map/hooks'
import { ReconnaissanceRow } from '#movement/reconnaissance/row'
import {
  useExtendReconnaissance,
  useReturnReconnaissance,
} from '#movement/reconnaissance/hooks'
import { useStartAdvance } from '#movement/reconnaissance/navigation'

interface Props {
  posts: TroopPost[]
  now: number
}

/**
 * « Reconnaissance (N) » tab of the movements page (slice 064): « Avancer vers… » puts the world in that mode around
 * the post, « Rentrer » sends the stack to the nearest place, « Prolonger » keeps it 24 h more.
 */
export const ReconnaissanceList: React.FC<Props> = ({ posts, now }) => {
  const { data: grid } = useWorldTerrain()
  const back = useReturnReconnaissance()
  const extend = useExtendReconnaissance()
  const startAdvance = useStartAdvance()
  const pending = back.isPending || extend.isPending

  return (
    <ul className="m-0 list-none space-y-2 p-0" aria-label="Reconnaissances">
      {posts.map(post => (
        <ReconnaissanceRow
          key={post.id}
          post={post}
          terrain={cellTerrain(grid, post.coordinates)}
          now={now}
          pending={pending}
          onAdvance={() => startAdvance(post)}
          onReturn={() => back.mutate({ post_id: post.id })}
          onExtend={() => extend.mutate({ post_id: post.id })}
        />
      ))}
    </ul>
  )
}
