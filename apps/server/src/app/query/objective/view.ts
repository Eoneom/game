import { ObjectiveView } from '@eoneom/api-client/src/endpoints/objective/shared'
import { ObjectiveStateQuery } from '#app/query/objective/state'
import { STORY_QUESTS } from '#content/quests/story'
import {
  STORY_CHAIN_TITLES,
  STORY_QUEST_TEXTS
} from '#content/quests/story-texts'
import {
  conditionCounters,
  conditionMetrics,
  conditionProgress,
  ObjectiveValues
} from '#core/objective/condition'
import {
  GUIDE_SKIP_DELAY_MS,
  GUIDE_STEPS,
  GUIDE_STEP_COUNT,
  guideStepIndex
} from '#core/objective/constant/guide'
import { objectiveCondition } from '#core/objective/objective'
import { PlayerObjective } from '#core/objective/type'

/** Counters and metrics the active rows need for their progress. */
export async function loadProgressValues({
  player_id,
  rows,
}: {
  player_id: string
  rows: PlayerObjective[]
}): Promise<ObjectiveValues> {
  const conditions = rows
    .filter(row => row.status === 'active')
    .map(row => objectiveCondition(row, STORY_QUESTS))
    .filter(condition => condition !== null)
  return new ObjectiveStateQuery().load({
    player_id,
    counters: [ ...new Set(conditions.flatMap(conditionCounters)) ],
    metrics: [ ...new Set(conditions.flatMap(conditionMetrics)) ],
  })
}

const resources = (reward: PlayerObjective['reward']): ObjectiveView['reward'] => ({ ...reward })

/** API view of a row; progress is read from `values` while active, full once completed. */
export function toObjectiveView(row: PlayerObjective, values: ObjectiveValues): ObjectiveView {
  const condition = objectiveCondition(row, STORY_QUESTS)
  const done = row.status !== 'active'
  const progress = condition && !done
    ? conditionProgress(condition, values, row.baseline)
    : {
      current: done && row.status !== 'expired' ? row.target : 0,
      target: row.target,
    }

  let position: ObjectiveView['position'] = null
  let chain_code: string | null = null
  let story: ObjectiveView['story'] = null
  let skippable_at: number | null = null

  if (row.kind === 'guide') {
    const index = guideStepIndex(row.code)
    position = {
      index: index + 1,
      total: GUIDE_STEP_COUNT,
    }
    skippable_at = GUIDE_STEPS[index]?.skippable ? row.assigned_at + GUIDE_SKIP_DELAY_MS : null
  }
  if (row.kind === 'story') {
    const quest = STORY_QUESTS.find(candidate => candidate.code === row.code)
    if (quest) {
      chain_code = quest.chain_code
      position = {
        index: quest.order,
        total: STORY_QUESTS.filter(candidate => candidate.chain_code === quest.chain_code).length,
      }
    }
    const text = STORY_QUEST_TEXTS[row.code]
    story = {
      title: text?.title ?? row.code,
      text: text?.text ?? '',
      chain_title: chain_code ? STORY_CHAIN_TITLES[chain_code] ?? null : null,
    }
  }

  return {
    id: row.id,
    kind: row.kind,
    code: row.code,
    status: row.status,
    progress,
    reward: resources(row.reward),
    skippable_at,
    expires_at: row.expires_at,
    position,
    chain_code,
    assigned_at: row.assigned_at,
    completed_at: row.completed_at,
    claimed_at: row.claimed_at,
    world_event_id: row.world_event_id,
    story,
  }
}
