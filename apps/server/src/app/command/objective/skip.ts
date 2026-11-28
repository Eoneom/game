import { ObjectiveView } from '@eoneom/api-client/src/endpoints/objective/shared'
import { Factory } from '#adapter/factory'
import {
  getOwnObjective,
  lockPlayerObjectives
} from '#app/command/objective/claim'
import { evaluateLockedPlayer } from '#app/command/objective/evaluate'
import {
  loadProgressValues,
  toObjectiveView
} from '#app/query/objective/view'
import { runCommand } from '#command/run'
import {
  GUIDE_SKIP_DELAY_MS,
  GUIDE_STEPS
} from '#core/objective/constant/guide'
import { ObjectiveError } from '#core/objective/error'

/**
 * `POST /objective/skip` (slice 052): a skippable Guide step active for at least 30 minutes closes without reward and
 * the next step opens.
 */
export async function skipObjective({
  player_id,
  objective_id,
  at,
}: {
  player_id: string
  objective_id: unknown
  at: number
}): Promise<{ objective: ObjectiveView }> {
  return runCommand('objective:skip', async () => {
    const repository = Factory.getRepository()
    await lockPlayerObjectives(player_id)
    const row = await getOwnObjective({
      player_id,
      objective_id,
    })
    const step = GUIDE_STEPS.find(candidate => candidate.code === row.code)
    if (row.kind !== 'guide' || row.status !== 'active' || !step?.skippable || row.assigned_at + GUIDE_SKIP_DELAY_MS > at) {
      throw new Error(ObjectiveError.NOT_SKIPPABLE)
    }
    if (!await repository.player_objective.transition({
      id: row.id,
      from: [ 'active' ],
      to: 'skipped',
      at,
    })) {
      throw new Error(ObjectiveError.NOT_SKIPPABLE)
    }
    await evaluateLockedPlayer({
      player_id,
      at,
    })
    const skipped = await repository.player_objective.getById(row.id) ?? row
    return {
      objective: toObjectiveView(skipped, await loadProgressValues({
        player_id,
        rows: [],
      })),
    }
  })
}
