import { Factory } from '#adapter/factory'
import { hourlyProduction } from '#app/command/objective/production'
import { ObjectiveCompletedPayload } from '#app/event-bus'
import { ObjectiveStateQuery } from '#app/query/objective/state'
import { runCommand } from '#command/run'
import { STORY_QUESTS } from '#content/quests/story'
import { AppEvent } from '#core/events'
import {
  conditionHolds,
  conditionMetrics,
  ObjectiveValues,
  StateMetric
} from '#core/objective/condition'
import {
  ACHIEVEMENT_CODES,
  ACHIEVEMENTS,
  AchievementCode,
  AchievementTier,
  reachedTiers
} from '#core/objective/constant/achievement'
import { isFeatureShipped } from '#core/objective/constant/feature'
import {
  GUIDE_BACKFILL_VETERAN_STEPS,
  GUIDE_STEPS
} from '#core/objective/constant/guide'
import {
  TASK_POOL,
  TaskDefinition
} from '#core/objective/constant/task'
import {
  BATTLE_COUNTER_CODES,
  CounterCode,
  STORED_COUNTER_CODES
} from '#core/objective/counter'
import {
  conditionTarget,
  objectiveCondition
} from '#core/objective/objective'
import { objectivePeriod } from '#core/objective/period'
import {
  drawTasks,
  eligibleTasks,
  taskReward,
  taskTarget
} from '#core/objective/task'
import {
  PlayerObjective,
  TaskKind
} from '#core/objective/type'

export type ObjectiveDelta = { counter: CounterCode, delta: number }

export type EvaluateParams = {
  player_id: string
  at: number
  /** Deltas of the fact that triggered the evaluation: a task drawn now counts them (baseline − delta). */
  deltas?: ObjectiveDelta[]
  /** Deployment backfill: no task draw, veterans' satisfied Guide steps closed without reward, no toast. */
  backfill?: boolean
}

const ALL_COUNTERS: CounterCode[] = [
  ...STORED_COUNTER_CODES,
  ...BATTLE_COUNTER_CODES,
]

const TASK_ELIGIBILITY_METRICS: StateMetric[] = TASK_POOL.flatMap(task => task.eligible ? conditionMetrics(task.eligible) : [])

/** Collected during a pass, emitted after the commit. */
class EvaluationChanges {
  changed = false
  readonly completed: Omit<ObjectiveCompletedPayload, 'player_id'>[] = []

  complete(event: Omit<ObjectiveCompletedPayload, 'player_id'>, silent: boolean): void {
    this.changed = true
    if (!silent) {
      this.completed.push(event)
    }
  }
}

export async function isSystemPlayer(player_id: string): Promise<boolean> {
  const player = await Factory.getRepository().player.get(player_id)
  return player.system_controlled
}

/**
 * One idempotent evaluation pass for a player (slice 052), in its own transaction (or the caller's): draws the
 * period's tasks, completes the objectives whose condition holds, advances the Guide, stores earned achievements and,
 * after the commit, emits `objective:completed` per completion and one `objective:updated`. Concurrent passes of one
 * player are serialised on its `meta:evaluation` counter row. System players are ignored.
 */
export async function evaluatePlayerObjectives(params: EvaluateParams): Promise<void> {
  await runCommand('objective:evaluate', async () => {
    if (await isSystemPlayer(params.player_id)) {
      return
    }
    await Factory.getRepository().player_counter.lockEvaluation({ player_id: params.player_id })
    await evaluateLockedPlayer(params)
  })
}

/** The pass itself: the caller holds the player's evaluation lock in the current transaction. */
export async function evaluateLockedPlayer({
  player_id,
  at,
  deltas = [],
  backfill = false,
}: EvaluateParams): Promise<void> {
  const repository = Factory.getRepository()
  const changes = new EvaluationChanges()

  await repository.player_objective.expireOverdue({
    player_id,
    at,
  })

  const daily = objectivePeriod({
    at,
    kind: 'daily',
  })
  const weekly = objectivePeriod({
    at,
    kind: 'weekly',
  })
  const [
    open_rows,
    guide_rows,
    period_rows,
  ] = await Promise.all([
    repository.player_objective.listByPlayer({
      player_id,
      statuses: [ 'active' ],
    }),
    repository.player_objective.listByPlayer({
      player_id,
      kinds: [ 'guide' ],
    }),
    backfill ? Promise.resolve([]) : repository.player_objective.listByPlayer({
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
  ])

  const draw_kinds: TaskKind[] = backfill ? [] : ([
    'daily',
    'weekly',
  ] as const).filter(kind => !period_rows.some(row => row.kind === kind))

  const guide_from = firstOpenGuideIndex(guide_rows)
  const metrics = new Set<StateMetric>([
    ...open_rows.flatMap(row => {
      const condition = objectiveCondition(row, STORY_QUESTS)
      return condition ? conditionMetrics(condition) : []
    }),
    ...GUIDE_STEPS.slice(guide_from).flatMap(step => conditionMetrics(step.condition)),
    ...(draw_kinds.length > 0 ? TASK_ELIGIBILITY_METRICS : []),
  ])
  const values = await new ObjectiveStateQuery().load({
    player_id,
    counters: ALL_COUNTERS,
    metrics: [ ...metrics ],
  })

  // 1. Period tasks: the previous period's open tasks expire, new ones are drawn.
  for (const kind of draw_kinds) {
    const period = kind === 'daily' ? daily : weekly
    await repository.player_objective.expireTasks({
      player_id,
      kind,
      period_key: period.key,
    })
    const drawn = drawTasks({
      player_id,
      period_key: period.key,
      reroll_index: 0,
      candidates: eligibleTasks(values),
    })
    const created = await createTasks({
      player_id,
      kind,
      period_key: period.key,
      period_end: period.end,
      tasks: drawn,
      values,
      deltas,
      at,
      rerolled: false,
    })
    open_rows.push(...created)
    changes.changed = true
  }

  // 2. Completion of every active non-Guide objective.
  for (const row of open_rows) {
    if (row.kind === 'guide' || row.status !== 'active') {
      continue
    }
    const condition = objectiveCondition(row, STORY_QUESTS)
    if (!condition || !conditionHolds(condition, values, row.baseline)) {
      continue
    }
    if (await repository.player_objective.transition({
      id: row.id,
      from: [ 'active' ],
      to: 'completed',
      at,
    })) {
      changes.complete({
        kind: row.kind,
        code: row.code,
        tier: null,
      }, backfill)
    }
  }

  // 3. Guide.
  const guide_finished = await advanceGuide({
    player_id,
    at,
    guide_rows,
    values,
    backfill,
    changes,
  })

  // 4. Achievements.
  await earnAchievements({
    player_id,
    at,
    values,
    guide_finished,
    backfill,
    changes,
  })

  if (!changes.changed) {
    return
  }
  const claimable_count = await countClaimable({
    player_id,
    at,
  })
  const event_bus = Factory.getEventBus()
  Factory.afterCommit(() => {
    for (const event of changes.completed) {
      event_bus.emit(AppEvent.ObjectiveCompleted, {
        player_id,
        ...event,
      })
    }
    event_bus.emit(AppEvent.ObjectiveUpdated, {
      player_id,
      claimable_count,
    })
  })
}

const isClosedGuideRow = (row: PlayerObjective): boolean => row.status === 'claimed' || row.status === 'skipped'

/**
 * Index of the first Guide step that is not closed (claimed or skipped); the line length when finished. It is the
 * player's position in the line, so a step added or moved in front of their progress is reached in order.
 */
function firstOpenGuideIndex(guide_rows: PlayerObjective[]): number {
  const closed = new Set(guide_rows.filter(isClosedGuideRow).map(row => row.code))
  const index = GUIDE_STEPS.findIndex(step => !closed.has(step.code))
  return index === -1 ? GUIDE_STEPS.length : index
}

async function createGuideRow({
  player_id,
  index,
  at,
  status,
  backfilled = false,
}: {
  player_id: string
  index: number
  at: number
  status: PlayerObjective['status']
  backfilled?: boolean
}): Promise<PlayerObjective> {
  const step = GUIDE_STEPS[index]
  const row: Omit<PlayerObjective, 'id'> = {
    player_id,
    kind: 'guide',
    code: step.code,
    period_key: null,
    baseline: 0,
    target: conditionTarget(step.condition),
    status,
    reward: status === 'claimed' && backfilled ? {} : step.reward,
    world_event_id: null,
    rerolled: false,
    backfilled,
    assigned_at: at,
    completed_at: status === 'completed' || status === 'claimed' ? at : null,
    claimed_at: status === 'claimed' ? at : null,
    expires_at: null,
  }
  const id = await Factory.getRepository().player_objective.create(row)
  return {
    ...row,
    id: id ?? '',
  }
}

/**
 * Opens step `index`: skipped at once when its feature has not shipped, else active. A step added behind the
 * player's progress (`passed_with` closed) closes at once instead: completed when its condition holds, else skipped.
 */
async function openGuideStep({
  player_id,
  index,
  rows,
  values,
  at,
}: {
  player_id: string
  index: number
  rows: PlayerObjective[]
  values: ObjectiveValues
  at: number
}): Promise<PlayerObjective> {
  const step = GUIDE_STEPS[index]
  let status: PlayerObjective['status'] = isFeatureShipped(step.requires) ? 'active' : 'skipped'
  if (status === 'active' && step.passed_with && rows.some(row => row.code === step.passed_with && isClosedGuideRow(row))) {
    status = conditionHolds(step.condition, values) ? 'completed' : 'skipped'
  }
  return createGuideRow({
    player_id,
    index,
    at,
    status,
  })
}

/**
 * The position is the first step not closed (`firstOpenGuideIndex`). While a step waits for its claim nothing else
 * opens; the step at the position opens when it has no row yet (a new player, the next step, or a step added or moved
 * in front of the player's progress), and an active one completes when its condition holds (even if it already held).
 * A claimed or skipped step moves the position on, evaluated in the same pass. Rows of later steps (opened under an
 * older order) wait, untouched, until the position reaches them. Returns whether the whole line is closed.
 */
async function advanceGuide({
  player_id,
  at,
  guide_rows,
  values,
  backfill,
  changes,
}: {
  player_id: string
  at: number
  guide_rows: PlayerObjective[]
  values: ObjectiveValues
  backfill: boolean
  changes: EvaluationChanges
}): Promise<boolean> {
  const repository = Factory.getRepository()
  const rows = [ ...guide_rows ]

  if (rows.length === 0 && backfill) {
    rows.push(...await backfillVeteranGuide({
      player_id,
      at,
      values,
    }))
    changes.changed = changes.changed || rows.length > 0
  }

  for (;;) {
    const index = firstOpenGuideIndex(rows)
    if (index >= GUIDE_STEPS.length) {
      return true
    }
    if (rows.some(row => row.status === 'completed')) {
      return false
    }
    const step = GUIDE_STEPS[index]
    const current = rows.find(row => row.code === step.code)

    if (!current) {
      const opened = await openGuideStep({
        player_id,
        index,
        rows,
        values,
        at,
      })
      rows.push(opened)
      changes.changed = true
      if (opened.status === 'completed') {
        changes.complete({
          kind: 'guide',
          code: opened.code,
          tier: null,
        }, backfill)
      }
      continue
    }

    if (conditionHolds(step.condition, values) && await repository.player_objective.transition({
      id: current.id,
      from: [ 'active' ],
      to: 'completed',
      at,
    })) {
      current.status = 'completed'
      changes.complete({
        kind: 'guide',
        code: current.code,
        tier: null,
      }, backfill)
    }
    return false
  }
}

/**
 * Backfill of a player without a Guide: when at least 8 leading steps already hold, they close as claimed without
 * reward (the Guide pays newcomers, not veterans); the advance then opens the first unsatisfied step. Otherwise
 * nothing is created here and the normal flow keeps every reward claimable one by one.
 */
async function backfillVeteranGuide({
  player_id,
  at,
  values,
}: {
  player_id: string
  at: number
  values: ObjectiveValues
}): Promise<PlayerObjective[]> {
  let satisfied = 0
  let prefix = 0
  for (const step of GUIDE_STEPS) {
    if (isFeatureShipped(step.requires)) {
      if (!conditionHolds(step.condition, values)) {
        break
      }
      satisfied++
    }
    prefix++
  }
  if (satisfied < GUIDE_BACKFILL_VETERAN_STEPS) {
    return []
  }

  const rows: PlayerObjective[] = []
  for (let index = 0; index < prefix; index++) {
    const shipped = isFeatureShipped(GUIDE_STEPS[index].requires)
    rows.push(await createGuideRow({
      player_id,
      index,
      at,
      status: shipped ? 'claimed' : 'skipped',
      backfilled: shipped,
    }))
  }
  return rows
}

/** Value an achievement measures. */
export function achievementValue(code: AchievementCode, values: ObjectiveValues, guide_finished: boolean): number {
  const measure = ACHIEVEMENTS[code].measure
  return measure.kind === 'guide' ? (guide_finished ? 1 : 0) : values.counters[measure.counter] ?? 0
}

async function earnAchievements({
  player_id,
  at,
  values,
  guide_finished,
  backfill,
  changes,
}: {
  player_id: string
  at: number
  values: ObjectiveValues
  guide_finished: boolean
  backfill: boolean
  changes: EvaluationChanges
}): Promise<void> {
  const repository = Factory.getRepository()
  const earned = new Set((await repository.player_achievement.listByPlayer({ player_id })).map(row => `${row.code}:${row.tier}`))
  const missing: { code: AchievementCode, tier: AchievementTier }[] = []
  for (const code of ACHIEVEMENT_CODES) {
    for (const tier of reachedTiers(code, achievementValue(code, values, guide_finished))) {
      if (!earned.has(`${code}:${tier}`)) {
        missing.push({
          code,
          tier,
        })
      }
    }
  }
  const inserted = await repository.player_achievement.insertMany({
    player_id,
    tiers: missing,
    earned_at: at,
    backfilled: backfill,
  })
  for (const {
    code, tier 
  } of inserted) {
    changes.complete({
      kind: 'achievement',
      code,
      tier,
    }, backfill)
  }
}

/** Creates drawn tasks with their baseline (minus the triggering delta) and their reward fixed now. */
export async function createTasks({
  player_id,
  kind,
  period_key,
  period_end,
  tasks,
  values,
  deltas,
  at,
  rerolled,
}: {
  player_id: string
  kind: TaskKind
  period_key: string
  period_end: number
  tasks: TaskDefinition[]
  values: ObjectiveValues
  deltas: ObjectiveDelta[]
  at: number
  rerolled: boolean
}): Promise<PlayerObjective[]> {
  if (tasks.length === 0) {
    return []
  }
  const reward = taskReward({
    hourly: await hourlyProduction({ player_id }),
    kind,
  })
  const created: PlayerObjective[] = []
  for (const task of tasks) {
    const triggering = deltas.filter(entry => entry.counter === task.counter).reduce((sum, entry) => sum + entry.delta, 0)
    const row: Omit<PlayerObjective, 'id'> = {
      player_id,
      kind,
      code: task.code,
      period_key,
      baseline: Math.max(0, (values.counters[task.counter] ?? 0) - triggering),
      target: taskTarget(task, kind),
      status: 'active',
      reward,
      world_event_id: null,
      rerolled,
      backfilled: false,
      assigned_at: at,
      completed_at: null,
      claimed_at: null,
      expires_at: period_end,
    }
    const id = await Factory.getRepository().player_objective.create(row)
    if (id) {
      created.push({
        ...row,
        id,
      })
    }
  }
  return created
}

/** Completed rows the player can claim now: the badge of the left column. */
export async function countClaimable({
  player_id,
  at,
}: {
  player_id: string
  at: number
}): Promise<number> {
  const rows = await Factory.getRepository().player_objective.listByPlayer({
    player_id,
    statuses: [ 'completed' ],
  })
  return rows.filter(row => isClaimableNow(row, at)).length
}

/** A completed row whose period or deadline has not passed. */
export const isClaimableNow = (row: PlayerObjective, at: number): boolean => row.status === 'completed' && (row.expires_at === null || row.expires_at > at)
