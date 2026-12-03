import React from 'react'
import type { TroopPost } from '@eoneom/api-client'

import { cellTerrain } from '#map/relief'
import { useWorldTerrain } from '#map/hooks'
import { PostRow } from '#movement/post/row'
import {
  useExtendPost,
  useResumePost,
  useReturnPost,
  useSetPostAmbush,
} from '#movement/post/hooks'
import { useStartAdvance } from '#movement/post/navigation'
import { movementSendPath, postSendSearch, useActingOrigin } from '#movement/navigation'

interface Props {
  posts: TroopPost[]
  now: number
}

const Group: React.FC<{ title: string, children: React.ReactNode }> = ({ title, children }) => (
  <section className="space-y-2" aria-label={title}>
    <h2 className="m-0 text-caption uppercase tracking-wider text-label">{title}</h2>
    <ul className="m-0 list-none space-y-2 p-0">{children}</ul>
  </section>
)

/**
 * « Sur le terrain (N) » tab of the movements page (slice 068 §15, was 064's « Reconnaissance »): two groups,
 * « Reconnaissances » and « Haltes et embuscades », each post with its orders.
 */
export const PostList: React.FC<Props> = ({ posts, now }) => {
  const { data: grid } = useWorldTerrain()
  const back = useReturnPost()
  const extend = useExtendPost()
  const resume = useResumePost()
  const ambush = useSetPostAmbush()
  const startAdvance = useStartAdvance()
  const origin = useActingOrigin()
  const pending = back.isPending || extend.isPending || resume.isPending || ambush.isPending

  const row = (post: TroopPost) => (
    <PostRow
      key={post.id}
      post={post}
      terrain={cellTerrain(grid, post.coordinates)}
      now={now}
      pending={pending}
      sendLink={origin ? { to: movementSendPath(origin), search: postSendSearch(post.id) } : null}
      onAdvance={() => startAdvance(post)}
      onReturn={() => back.mutate({ post_id: post.id })}
      onExtend={() => extend.mutate({ post_id: post.id })}
      onResume={() => resume.mutate({ post_id: post.id })}
      onAmbush={(enabled, combat_strategy) => ambush.mutate({ post_id: post.id, enabled, combat_strategy: enabled ? combat_strategy : undefined })}
    />
  )
  const reconnaissances = posts.filter(post => post.kind === 'reconnaissance' && post.stance === 'hold')
  const others = posts.filter(post => !reconnaissances.includes(post))

  return (
    <div className="space-y-4">
      {reconnaissances.length > 0 && <Group title="Reconnaissances">{reconnaissances.map(row)}</Group>}
      {others.length > 0 && <Group title="Haltes et embuscades">{others.map(row)}</Group>}
    </div>
  )
}
