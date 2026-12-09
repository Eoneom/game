import { BuildingCode } from '../building/constant/code'
import { TechnologyCode } from '../technology/constant/code'
import type { TroopRole } from '../troop/constant/role'
import {
  CounterCode,
  isBattleCounter,
  isStoredCounter
} from './counter'

/** Values read from the current game state on evaluation (slice 052, `ObjectiveStateQuery`). */
export type StateMetric =
  | `building_level:${BuildingCode}`
  | `technology_level:${TechnologyCode}`
  | `troops_owned:${TroopRole}`
  | 'cities_owned'
  | 'outposts_owned'
  /** Permanent outposts with at least one gatherer (cultivator or salvager) stationed on them. */
  | 'outposts_worked'
  | 'in_alliance'
  /** Slice 056: 1 while the player belongs to a guild. */
  | 'in_guild'
  | `story:has_fragment:${string}`
  | `story:site_visited:${string}`
  | `story:fragment_count:${string}`
  | `story:holds_relic:${string}`

/** An objective condition is data (slice 052). */
export type ObjectiveCondition =
  /** Absolute counter value (guide, achievements, story); stored or battle code. */
  | { kind: 'counter', counter: CounterCode, target: number }
  /** Counter value minus the objective's baseline (tasks). */
  | { kind: 'counter_delta', counter: CounterCode, target: number }
  /** Metric ≥ target. */
  | { kind: 'state', metric: StateMetric, target: number }
  | { kind: 'all', conditions: ObjectiveCondition[] }
  | { kind: 'any', conditions: ObjectiveCondition[] }

/** Values an evaluation reads: counters (stored and battle) and state metrics; missing = 0. */
export type ObjectiveValues = {
  counters: Partial<Record<CounterCode, number>>
  metrics: Partial<Record<StateMetric, number>>
}

type ObjectiveProgress = { current: number, target: number }

const counterValue = (values: ObjectiveValues, counter: CounterCode): number => values.counters[counter] ?? 0

/** `baseline` only matters for `counter_delta` (tasks). */
export function conditionHolds(condition: ObjectiveCondition, values: ObjectiveValues, baseline = 0): boolean {
  switch (condition.kind) {
  case 'counter':
    return counterValue(values, condition.counter) >= condition.target
  case 'counter_delta':
    return counterValue(values, condition.counter) - baseline >= condition.target
  case 'state':
    return (values.metrics[condition.metric] ?? 0) >= condition.target
  case 'all':
    return condition.conditions.every(sub => conditionHolds(sub, values, baseline))
  case 'any':
    return condition.conditions.some(sub => conditionHolds(sub, values, baseline))
  }
}

/**
 * Shown progress: `min(current, target) / target` for single conditions, satisfied sub-conditions for `all`, the
 * closest sub-condition for `any`.
 */
export function conditionProgress(condition: ObjectiveCondition, values: ObjectiveValues, baseline = 0): ObjectiveProgress {
  switch (condition.kind) {
  case 'counter':
    return {
      current: Math.min(counterValue(values, condition.counter), condition.target),
      target: condition.target,
    }
  case 'counter_delta':
    return {
      current: Math.max(0, Math.min(counterValue(values, condition.counter) - baseline, condition.target)),
      target: condition.target,
    }
  case 'state':
    return {
      current: Math.min(values.metrics[condition.metric] ?? 0, condition.target),
      target: condition.target,
    }
  case 'all':
    return {
      current: condition.conditions.filter(sub => conditionHolds(sub, values, baseline)).length,
      target: condition.conditions.length,
    }
  case 'any': {
    const progresses = condition.conditions.map(sub => conditionProgress(sub, values, baseline))
    return progresses.reduce((best, progress) => progress.current / progress.target > best.current / best.target ? progress : best)
  }
  }
}

/** Every counter a condition reads. */
export function conditionCounters(condition: ObjectiveCondition): CounterCode[] {
  switch (condition.kind) {
  case 'counter':
  case 'counter_delta':
    return [ condition.counter ]
  case 'state':
    return []
  case 'all':
  case 'any':
    return condition.conditions.flatMap(conditionCounters)
  }
}

/** Every state metric a condition reads. */
export function conditionMetrics(condition: ObjectiveCondition): StateMetric[] {
  switch (condition.kind) {
  case 'state':
    return [ condition.metric ]
  case 'counter':
  case 'counter_delta':
    return []
  case 'all':
  case 'any':
    return condition.conditions.flatMap(conditionMetrics)
  }
}

/** A building or technology at a level that a condition names (slice 078). */
export type ObjectiveTarget =
  | { kind: 'building', code: BuildingCode, level: number }
  | { kind: 'technology', code: TechnologyCode, level: number }

const BUILDING_CODES = new Set<string>(Object.values(BuildingCode))
const TECHNOLOGY_CODES = new Set<string>(Object.values(TechnologyCode))

const stateTarget = (metric: StateMetric, level: number): ObjectiveTarget | null => {
  const separator = metric.indexOf(':')
  const prefix = metric.slice(0, separator)
  const code = metric.slice(separator + 1)
  if (prefix === 'building_level' && BUILDING_CODES.has(code)) {
    return {
      kind: 'building',
      code: code as BuildingCode,
      level,
    }
  }
  if (prefix === 'technology_level' && TECHNOLOGY_CODES.has(code)) {
    return {
      kind: 'technology',
      code: code as TechnologyCode,
      level,
    }
  }
  return null
}

const namedTargets = (condition: ObjectiveCondition): ObjectiveTarget[] => {
  switch (condition.kind) {
  case 'state': {
    const target = stateTarget(condition.metric, condition.target)
    return target ? [ target ] : []
  }
  case 'counter':
  case 'counter_delta':
    return []
  case 'all':
  case 'any':
    return condition.conditions.flatMap(namedTargets)
  }
}

/**
 * The buildings and technologies a condition names (slice 078): every `state` condition on `building_level:<code>`
 * or `technology_level:<code>`, through `all` and `any`, in condition order. Unknown codes are skipped; an entry
 * named twice keeps its first position with the highest level.
 */
export function conditionTargets(condition: ObjectiveCondition): ObjectiveTarget[] {
  const targets: ObjectiveTarget[] = []
  for (const target of namedTargets(condition)) {
    const kept = targets.find(candidate => candidate.kind === target.kind && candidate.code === target.code)
    if (!kept) {
      targets.push(target)
    } else if (target.level > kept.level) {
      kept.level = target.level
    }
  }
  return targets
}

const METRIC_PATTERNS: RegExp[] = [
  /^building_level:[a-z_]+$/,
  /^technology_level:[a-z_]+$/,
  /^troops_owned:(scout|founder|carrier|cultivator|salvager|combat)$/,
  /^cities_owned$/,
  /^outposts_owned$/,
  /^outposts_worked$/,
  /^in_alliance$/,
  /^in_guild$/,
  /^story:(has_fragment|site_visited|fragment_count|holds_relic):[A-Za-z0-9_.-]+$/,
]

const isKnownMetric = (metric: string): boolean => METRIC_PATTERNS.some(pattern => pattern.test(metric))

/** Every counter and metric of the condition is known (story quest validation at boot). */
export function isConditionValid(condition: ObjectiveCondition): boolean {
  switch (condition.kind) {
  case 'counter':
  case 'counter_delta':
    return (isStoredCounter(condition.counter) || isBattleCounter(condition.counter)) && condition.target > 0
  case 'state':
    return isKnownMetric(condition.metric) && condition.target > 0
  case 'all':
  case 'any':
    return condition.conditions.length > 0 && condition.conditions.every(isConditionValid)
  }
}
