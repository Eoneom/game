import { ObjectiveView } from '@eoneom/api-client/src/endpoints/objective/shared'
import { Factory } from '#adapter/factory'
import {
  getOwnObjective,
  lockPlayerObjectives
} from '#app/command/objective/claim'
import { createTasks } from '#app/command/objective/evaluate'
import { ObjectiveStateQuery } from '#app/query/objective/state'
import {
  loadProgressValues,
  toObjectiveView
} from '#app/query/objective/view'
import { runCommand } from '#command/run'
import { conditionMetrics } from '#core/objective/condition'
import { TASK_POOL } from '#core/objective/constant/task'
import {
  BATTLE_COUNTER_CODES,
  STORED_COUNTER_CODES
} from '#core/objective/counter'
import { ObjectiveError } from '#core/objective/error'
import { objectivePeriod } from '#core/objective/period'
import {
  drawTasks,
  eligibleTasks
} from '#core/objective/task'

/**
 * `POST /objective/task/reroll` (slice 052): replaces an active daily task, once per daily period, by one drawn
 * among the eligible tasks not already shown today (seeded with reroll index 1). The replaced row is deleted.
 */
export async function rerollTask({
  player_id,
  objective_id,
  at,
}: {
  player_id: string
  objective_id: unknown
  at: number
}): Promise<{ removed_id: string, task: ObjectiveView }> {
  return runCommand('objective:reroll', async () => {
    const repository = Factory.getRepository()
    await lockPlayerObjectives(player_id)
    const row = await getOwnObjective({
      player_id,
      objective_id,
    })
    const period = objectivePeriod({
      at,
      kind: 'daily',
    })
    if (row.kind !== 'daily' || row.status !== 'active' || row.period_key !== period.key) {
      throw new Error(ObjectiveError.NOT_REROLLABLE)
    }
    const today = await repository.player_objective.listByPlayer({
      player_id,
      kinds: [ 'daily' ],
      period_keys: [ period.key ],
    })
    if (today.some(task => task.rerolled)) {
      throw new Error(ObjectiveError.REROLL_USED)
    }

    const values = await new ObjectiveStateQuery().load({
      player_id,
      counters: [
        ...STORED_COUNTER_CODES,
        ...BATTLE_COUNTER_CODES,
      ],
      metrics: TASK_POOL.flatMap(task => task.eligible ? conditionMetrics(task.eligible) : []),
    })
    const shown = new Set(today.map(task => task.code))
    const [ replacement ] = drawTasks({
      player_id,
      period_key: period.key,
      reroll_index: 1,
      candidates: eligibleTasks(values).filter(task => !shown.has(task.code)),
      count: 1,
    })
    if (!replacement) {
      throw new Error(ObjectiveError.NOT_REROLLABLE)
    }

    await repository.player_objective.delete(row.id)
    const [ created ] = await createTasks({
      player_id,
      kind: 'daily',
      period_key: period.key,
      period_end: period.end,
      tasks: [ replacement ],
      values,
      deltas: [],
      at,
      rerolled: true,
    })
    if (!created) {
      throw new Error(ObjectiveError.NOT_REROLLABLE)
    }
    return {
      removed_id: row.id,
      task: toObjectiveView(created, await loadProgressValues({
        player_id,
        rows: [ created ],
      })),
    }
  })
}
