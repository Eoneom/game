import { ObjectiveOverviewDataResponse } from '@eoneom/api-client/src/endpoints/objective/overview'
import { Factory } from '#adapter/factory'
import { isClaimableNow } from '#app/command/objective/evaluate'
import {
  loadProgressValues,
  toObjectiveView
} from '#app/query/objective/view'
import {
  GUIDE_STEP_COUNT,
  GUIDE_STEPS,
  GuideStepCode,
  guideStepIndex
} from '#core/objective/constant/guide'
import { objectivePeriod } from '#core/objective/period'
import { PlayerObjective } from '#core/objective/type'

/** Claimed story quests kept in the « Quêtes » tab. */
const CLAIMED_STORY_LIMIT = 20

/** `GET /objective` (slice 052), read after the evaluation pass. */
export async function getObjectiveOverview({
  player_id,
  at,
}: {
  player_id: string
  at: number
}): Promise<ObjectiveOverviewDataResponse> {
  const repository = Factory.getRepository()
  const daily = objectivePeriod({
    at,
    kind: 'daily',
  })
  const weekly = objectivePeriod({
    at,
    kind: 'weekly',
  })
  const [
    guide_rows,
    task_rows,
    story_rows,
    reward_rows,
  ] = await Promise.all([
    repository.player_objective.listByPlayer({
      player_id,
      kinds: [ 'guide' ],
    }),
    repository.player_objective.listByPlayer({
      player_id,
      kinds: [
        'daily',
        'weekly',
      ],
      period_keys: [
        daily.key,
        weekly.key,
      ],
    }),
    repository.player_objective.listByPlayer({
      player_id,
      kinds: [ 'story' ],
    }),
    repository.player_objective.listByPlayer({
      player_id,
      kinds: [ 'reward' ],
      statuses: [ 'completed' ],
    }),
  ])

  const current_guide = [ ...guide_rows ]
    .filter(row => row.status === 'active' || row.status === 'completed')
    .sort((a, b) => guideStepIndex(a.code) - guideStepIndex(b.code))[0] ?? null
  const closed = guide_rows.filter(row => row.status === 'claimed' || row.status === 'skipped')
  // Steps skipped because their feature has not shipped are never shown (slice 049 steps).
  const shown_closed = closed
    .filter(row => !(row.status === 'skipped' && GUIDE_STEPS[guideStepIndex(row.code)]?.requires))
    .sort((a, b) => guideStepIndex(a.code) - guideStepIndex(b.code))

  const open_story = story_rows.filter(row => row.status === 'active' || row.status === 'completed')
  const claimed_story = story_rows
    .filter(row => row.status === 'claimed')
    .sort((a, b) => (b.claimed_at ?? 0) - (a.claimed_at ?? 0))
    .slice(0, CLAIMED_STORY_LIMIT)
  const rewards = reward_rows.filter(row => isClaimableNow(row, at))

  const values = await loadProgressValues({
    player_id,
    rows: [
      ...(current_guide ? [ current_guide ] : []),
      ...task_rows,
      ...open_story,
    ],
  })
  const view = (row: PlayerObjective) => toObjectiveView(row, values)
  const daily_tasks = task_rows.filter(row => row.kind === 'daily')

  return {
    guide: {
      current: current_guide ? view(current_guide) : null,
      done: shown_closed.length,
      total: GUIDE_STEP_COUNT,
      finished: closed.length >= GUIDE_STEP_COUNT,
      closed: shown_closed.map(row => ({
        code: row.code as GuideStepCode,
        status: row.status as 'claimed' | 'skipped',
      })),
    },
    daily: {
      period_end: daily.end,
      reroll_available: !daily_tasks.some(row => row.rerolled),
      tasks: daily_tasks.map(view),
    },
    weekly: {
      period_end: weekly.end,
      tasks: task_rows.filter(row => row.kind === 'weekly').map(view),
    },
    story: [
      ...open_story,
      ...claimed_story,
    ].map(view),
    rewards: rewards.map(view),
    claimable_count: [
      ...guide_rows,
      ...task_rows,
      ...story_rows,
      ...reward_rows,
    ].filter(row => isClaimableNow(row, at)).length,
  }
}
