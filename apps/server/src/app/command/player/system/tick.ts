import { Factory } from '#adapter/factory'
import { systemPlayerTickIntervalMs } from '#app/scheduling/intervals'
import {
  collectAiState,
  loadHumanRanking,
  type HumanRanking,
} from '#app/query/player/system/ai-state'
import { collectSystemPlayerStatsSnapshot } from '#app/query/admin/system-player-stats'
import { executeSystemStep } from '#command/player/system/execute'
import { emitSystemPlayerTickObservability } from '#command/player/system/emit-observability'
import { emitSystemPlayerStatsUpdated } from '#command/player/system/emit-stats'
import {
  SYSTEM_MAX_ACTIONS_PER_TICK,
  SYSTEM_MAX_REPLANS_PER_TICK,
} from '#core/player/system/constants'
import {
  chooseCitySite,
  generateGoalPlans,
} from '#core/player/system/goal/generator'
import {
  recordTickInMemory,
  refreshMemoryBeforePlan,
  type SystemStepOutcome,
} from '#core/player/system/goal/memory-update'
import { AiGoalCode } from '#core/player/system/goal/type'
import { planSystemPlayerSteps } from '#core/player/system/planner'
import type { SystemPlayerTickAttempt } from '#core/system-player/observability/attempt'
import type { SystemTickCategory } from '#core/player/system/tick-category'
import { now } from '#shared/time'
import { decideOccupationSteps } from '#core/player/system/goal/occupation'
import { rosterFor } from '#core/player/system/goal/roster'
import type { AiState } from '#core/player/system/goal/type'

export type SystemPlayerTickCommittedAction = {
  category: SystemTickCategory
  /** Goal the step served (slice 058). */
  goal?: string
  payload: Record<string, unknown>
}

export type SystemPlayerTickResult = {
  committed_actions: SystemPlayerTickCommittedAction[]
  attempts: SystemPlayerTickAttempt[]
}

/** A domain refusal (`area:code`): the step is skipped, the tick goes on. Anything else is a tick error. */
export function isDomainError(err: unknown): err is Error {
  return err instanceof Error && /^[a-z][a-z0-9_-]*(:[a-z0-9_-]+)+$/.test(err.message)
}

/**
 * One AI empire's tick (slice 058 §1): read the state, generate the goals and their chains, place the steps on the
 * queues, run them through the human commands, record goals and decisions in memory; replan with a fresh state while
 * steps succeed, up to `SYSTEM_MAX_ACTIONS_PER_TICK` committed steps.
 */
export async function runSystemPlayerTick({
  player_id,
  ranking,
  tick_interval_ms,
  max_actions = SYSTEM_MAX_ACTIONS_PER_TICK,
}: {
  player_id: string
  ranking: HumanRanking
  tick_interval_ms: number
  max_actions?: number
}): Promise<SystemPlayerTickResult> {
  const repository = Factory.getRepository()
  const committed_actions: SystemPlayerTickCommittedAction[] = []
  const attempts: SystemPlayerTickAttempt[] = []

  for (let round = 0; round <= SYSTEM_MAX_REPLANS_PER_TICK && committed_actions.length < max_actions; round += 1) {
    const at = now()
    const state = await collectAiState({
      player_id,
      now: at,
      tick_interval_ms,
      ranking,
    })
    if (!state) {
      break
    }
    if (round === 0) {
      // Slice 070 §8: the occupations (as occupier and as owner) before the goals.
      await runOccupationSteps({
        player_id,
        state,
        at,
        committed_actions,
        attempts,
      })
    }
    const {
      plans, deficits, blocking 
    } = generateGoalPlans(state)
    const founding = plans.find(goal => goal.code === AiGoalCode.FOUND_CITY)
    const memory = refreshMemoryBeforePlan({
      state,
      blocking,
      city_site: founding && founding.status !== 'done' ? chooseCitySite(state, deficits) : null,
    })
    const plan = planSystemPlayerSteps({
      ...state,
      memory,
    }, plans, max_actions - committed_actions.length)

    const outcomes: SystemStepOutcome[] = []
    for (const planned of plan.steps) {
      try {
        const payload = await executeSystemStep({
          player_id,
          step: planned.step,
        })
        outcomes.push({
          step: planned,
          result: 'success',
        })
        committed_actions.push({
          category: planned.step.kind,
          goal: planned.goal,
          payload: {
            ...payload,
            goal: planned.goal,
            label: planned.label,
          },
        })
        attempts.push({
          category: planned.step.kind,
          result: 'success',
          goal: planned.goal,
        })
      } catch (err) {
        if (!isDomainError(err)) {
          throw err
        }
        outcomes.push({
          step: planned,
          result: 'skipped',
          reason: err.message,
        })
        attempts.push({
          category: planned.step.kind,
          result: 'skipped',
          goal: planned.goal,
          reason: err.message,
        })
      }
    }

    await repository.system_player_memory.upsert(player_id, recordTickInMemory({
      memory,
      goals: plan.goals,
      outcomes,
      skipped: plan.skipped,
      now: at,
    }))
    if (!outcomes.some(outcome => outcome.result === 'success')) {
      break
    }
  }

  return {
    committed_actions,
    attempts,
  }
}

/** Slice 070 §8: what the AI does about its occupations, through the same commands as a player. */
async function runOccupationSteps({
  player_id,
  state,
  at,
  committed_actions,
  attempts,
}: {
  player_id: string
  state: AiState
  at: number
  committed_actions: SystemPlayerTickCommittedAction[]
  attempts: SystemPlayerTickAttempt[]
}): Promise<void> {
  const occupations = await Factory.getOccupationPort().viewsFor({
    player_id,
    at,
  })
  if (occupations.length === 0) {
    return
  }
  const steps = decideOccupationSteps({
    occupations,
    cities: state.cities,
    movements: state.movements,
    roster: rosterFor(state.player.faction_code),
    now: at,
  })
  for (const { step, label } of steps) {
    try {
      const payload = await executeSystemStep({
        player_id,
        step,
      })
      committed_actions.push({
        category: step.kind,
        goal: OCCUPATION_GOAL,
        payload: {
          ...payload,
          goal: OCCUPATION_GOAL,
          label,
        },
      })
      attempts.push({
        category: step.kind,
        result: 'success',
        goal: OCCUPATION_GOAL,
      })
    } catch (err) {
      if (!isDomainError(err)) {
        throw err
      }
      attempts.push({
        category: step.kind,
        result: 'skipped',
        goal: OCCUPATION_GOAL,
        reason: err.message,
      })
    }
  }
}

const OCCUPATION_GOAL = 'occupation'

export async function tickSystemPlayers({ tick_index }: { tick_index: number }): Promise<void> {
  const repository = Factory.getRepository()
  const job_queue = Factory.getJobQueue()
  const logger = Factory.getTickLogger('app:command:player:system:tick')
  const tick_at = now()
  const tick_interval_ms = systemPlayerTickIntervalMs()

  const players = await repository.player.listSystemControlled()
  let ranking: HumanRanking | null = null
  for (const player of players) {
    try {
      ranking ??= await loadHumanRanking()
      const result = await runSystemPlayerTick({
        player_id: player.id,
        ranking,
        tick_interval_ms,
      })
      logger.debug('system player tick', {
        player_id: player.id,
        tick_index,
        committed_count: result.committed_actions.length,
      })
      const outcome = result.committed_actions.length === 0
        ? 'idle'
        : result.committed_actions.length === 1 ? 'success' : 'partial'
      emitSystemPlayerTickObservability({
        player_id: player.id,
        player_name: player.name,
        tick_index,
        committed_at: tick_at,
        outcome,
        attempts: result.attempts,
        ...(outcome === 'idle' ? {} : { committed_actions: result.committed_actions }),
      })
      if (outcome !== 'idle') {
        emitSystemPlayerStatsUpdated(await collectSystemPlayerStatsSnapshot({
          player_id: player.id,
          player_name: player.name,
        }))
      }
    } catch (err) {
      logger.error('system player tick failed', {
        player_id: player.id,
        tick_index,
        err,
      })
      emitSystemPlayerTickObservability({
        player_id: player.id,
        player_name: player.name,
        tick_index,
        committed_at: tick_at,
        outcome: 'error',
        attempts: [],
        error: err,
      })
    }
  }

  await job_queue.scheduleSystemPlayerTick({
    execute_at: tick_at + tick_interval_ms,
    tick_index: tick_index + 1,
  })
}
