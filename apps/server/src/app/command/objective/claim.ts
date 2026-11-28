import { ObjectiveView } from '@eoneom/api-client/src/endpoints/objective/shared'
import { Factory } from '#adapter/factory'
import {
  evaluateLockedPlayer,
  isClaimableNow,
  isSystemPlayer
} from '#app/command/objective/evaluate'
import { startStoryQuest } from '#app/command/objective/start-story-quest'
import {
  loadProgressValues,
  toObjectiveView
} from '#app/query/objective/view'
import { runCommand } from '#command/run'
import { STORY_QUESTS } from '#content/quests/story'
import { CityEntity } from '#core/city/entity'
import { CityError } from '#core/city/error'
import { ObjectiveError } from '#core/objective/error'
import { isClaimAllKind } from '#core/objective/objective'
import { findStoryQuestStep } from '#core/objective/story'
import {
  ObjectiveReward,
  PlayerObjective
} from '#core/objective/type'
import { isId } from '#shared/identification'
import { Resource } from '#shared/resource'

const EMPTY: Resource = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

const toResource = (reward: ObjectiveReward): Resource => ({
  plastic: reward.plastic ?? 0,
  mushroom: reward.mushroom ?? 0,
  plasma: reward.plasma ?? 0,
  water: reward.water ?? 0,
})

const addResources = (a: Resource, b: Resource): Resource => ({
  plastic: a.plastic + b.plastic,
  mushroom: a.mushroom + b.mushroom,
  plasma: a.plasma + b.plasma,
  water: a.water + b.water,
})

/** The caller's own row, `objective:not-found` otherwise. */
export async function getOwnObjective({
  player_id,
  objective_id,
}: {
  player_id: string
  objective_id: unknown
}): Promise<PlayerObjective> {
  if (!isId(objective_id)) {
    throw new Error(ObjectiveError.NOT_FOUND)
  }
  const row = await Factory.getRepository().player_objective.getById(objective_id)
  if (!row || row.player_id !== player_id) {
    throw new Error(ObjectiveError.NOT_FOUND)
  }
  return row
}

/** Locks the player's evaluation row; system players never have objectives. */
export async function lockPlayerObjectives(player_id: string): Promise<void> {
  if (await isSystemPlayer(player_id)) {
    throw new Error(ObjectiveError.NOT_FOUND)
  }
  await Factory.getRepository().player_counter.lockEvaluation({ player_id })
}

async function getOwnCity({
  player_id,
  city_id,
}: {
  player_id: string
  city_id: unknown
}): Promise<CityEntity> {
  if (!isId(city_id)) {
    throw new Error(CityError.NOT_OWNER)
  }
  const city = await Factory.getRepository().city.get(city_id)
  if (!city.isOwnedBy(player_id)) {
    throw new Error(CityError.NOT_OWNER)
  }
  return city
}

/** Credits the city's stock with refund semantics: no warehouse cap, like deliveries (slice 035). */
async function creditCity(city: CityEntity, resources: Resource): Promise<void> {
  if (resources.plastic + resources.mushroom + resources.plasma + resources.water <= 0) {
    return
  }
  const repository = Factory.getRepository()
  const stock = await repository.resource_stock.getByCellId({ cell_id: city.cell_id })
  await repository.resource_stock.updateOne(stock.refund({ resource: resources }))
}

/** What a claim triggers beyond the resources: task counters, story grants and the next story step. */
async function afterClaim(row: PlayerObjective, at: number): Promise<void> {
  const recorder = Factory.getObjectiveRecorder()
  if (row.kind === 'daily' || row.kind === 'weekly') {
    await recorder.count({
      player_id: row.player_id,
      counter: row.kind === 'daily' ? 'daily_tasks_claimed' : 'weekly_tasks_claimed',
    })
    return
  }
  if (row.kind !== 'story') {
    return
  }
  const quest = STORY_QUESTS.find(candidate => candidate.code === row.code)
  if (!quest) {
    return
  }
  if (quest.reward.grants?.length) {
    await Factory.getStoryGrantPort().grant({
      player_id: row.player_id,
      grants: quest.reward.grants,
    })
  }
  const next = findStoryQuestStep(STORY_QUESTS, quest.chain_code, quest.order + 1)
  if (next && !quest.is_final) {
    await startStoryQuest({
      player_id: row.player_id,
      quest_code: next.code,
      at,
    })
  }
}

/**
 * `POST /objective/claim` (slice 052): a completed objective's reward goes to one of the player's cities; the
 * conditional update makes a double click harmless. A Guide claim opens the next step in the same transaction.
 */
export async function claimObjective({
  player_id,
  objective_id,
  city_id,
  at,
}: {
  player_id: string
  objective_id: unknown
  city_id: unknown
  at: number
}): Promise<{ objective: ObjectiveView, credited: Resource }> {
  return runCommand('objective:claim', async () => {
    const repository = Factory.getRepository()
    await lockPlayerObjectives(player_id)
    const row = await getOwnObjective({
      player_id,
      objective_id,
    })
    if (!isClaimableNow(row, at)) {
      throw new Error(ObjectiveError.NOT_CLAIMABLE)
    }
    const city = await getOwnCity({
      player_id,
      city_id,
    })
    if (!await repository.player_objective.transition({
      id: row.id,
      from: [ 'completed' ],
      to: 'claimed',
      at,
    })) {
      throw new Error(ObjectiveError.NOT_CLAIMABLE)
    }
    const credited = toResource(row.reward)
    await creditCity(city, credited)
    await afterClaim(row, at)
    await evaluateLockedPlayer({
      player_id,
      at,
    })

    const claimed = await repository.player_objective.getById(row.id) ?? row
    return {
      objective: toObjectiveView(claimed, await loadProgressValues({
        player_id,
        rows: [],
      })),
      credited,
    }
  })
}

/** `POST /objective/claim-all` (slice 052): every completed task and world event reward, never Guide steps nor story quests. */
export async function claimAllObjectives({
  player_id,
  city_id,
  at,
}: {
  player_id: string
  city_id: unknown
  at: number
}): Promise<{ claimed: number, credited: Resource }> {
  return runCommand('objective:claim-all', async () => {
    const repository = Factory.getRepository()
    await lockPlayerObjectives(player_id)
    const city = await getOwnCity({
      player_id,
      city_id,
    })
    const rows = (await repository.player_objective.listByPlayer({
      player_id,
      statuses: [ 'completed' ],
    })).filter(row => isClaimAllKind(row.kind) && isClaimableNow(row, at))

    let credited = EMPTY
    let claimed = 0
    for (const row of rows) {
      if (await repository.player_objective.transition({
        id: row.id,
        from: [ 'completed' ],
        to: 'claimed',
        at,
      })) {
        credited = addResources(credited, toResource(row.reward))
        claimed++
        await afterClaim(row, at)
      }
    }
    await creditCity(city, credited)
    if (claimed > 0) {
      await evaluateLockedPlayer({
        player_id,
        at,
      })
    }
    return {
      claimed,
      credited,
    }
  })
}
