import {
  SYSTEM_ARMY_POWER_UNIT_VALUE,
  SYSTEM_SPY_REPORT_MAX_AGE_HOURS,
  SYSTEM_THREAT_MEMORY_DAYS,
} from '#core/player/system/constants'
import {
  appendDecisions,
  appendFailedBaseCell,
  type SystemPlayerAttackerMemory,
  type SystemPlayerDecisionMemory,
  type SystemPlayerMemory,
  type SystemPlayerThreatMemory,
} from '#core/player/system/memory'
import { isTroopUnlocked } from '#core/player/system/goal/chain'
import {
  countOf,
  gameHoursMs,
  rosterFor,
} from '#core/player/system/goal/roster'
import type {
  AiGoalPlan,
  AiKnownCell,
  AiPlannedStep,
  AiState,
} from '#core/player/system/goal/type'
import { OutpostType } from '#core/outpost/constant/type'
import { RankingService } from '#core/ranking/service'
import type { Resource } from '#shared/resource'
import { encodePath } from '#core/world/path/encoding'
import { AMBUSH_CADENCE_REASON } from '#core/player/system/goal/field'
import { AiGoalCode } from '#core/player/system/goal/type'

const keepSince = (record: Record<string, number>, ids: readonly string[], now: number): Record<string, number> => Object.fromEntries(ids.map(id => [
  id,
  record[id] ?? now,
]))

/**
 * Memory before planning (slice 058 §5, §9): first-seen times of cities and outposts, outposts without gatherer,
 * attacks of 7 days and their attackers (a lost city or outpost marks its last attacker as a captor), movement
 * saturation (028), pacing, the reserved city site, pending spies and raids, resources blocking the top goal.
 */
export function refreshMemoryBeforePlan({
  state,
  blocking,
  city_site,
}: {
  state: AiState
  blocking: ReadonlySet<keyof Resource>
  city_site: AiKnownCell | null
}): SystemPlayerMemory {
  const {
    memory, now 
  } = state
  const roster = rosterFor(state.player.faction_code)
  const capital = state.cities.find(city => city.is_capital) ?? state.cities[0]
  const gatherers_unlocked = Boolean(capital && roster.cultivator && isTroopUnlocked(roster.cultivator, {
    building: capital.levels,
    technology: state.technologies,
  }))

  const city_ids = state.cities.map(city => city.id)
  const outpost_ids = state.outposts.map(outpost => outpost.id)
  const without_gatherer = state.outposts
    .filter(outpost => outpost.type === OutpostType.PERMANENT && gatherers_unlocked)
    .filter(outpost => countOf(outpost.troops, roster.cultivator) + countOf(outpost.troops, roster.salvager)
      + countOf(outpost.incoming, roster.cultivator) + countOf(outpost.incoming, roster.salvager) === 0)
    .map(outpost => outpost.id)

  const threat_since = now - gameHoursMs(24 * SYSTEM_THREAT_MEMORY_DAYS)
  const known_threats = new Set(memory.threats.map(threat => threat.movement_id))
  const new_threats: SystemPlayerThreatMemory[] = state.incoming
    .filter(attack => !known_threats.has(attack.id))
    .map(attack => ({
      movement_id: attack.id,
      attacker_player_id: attack.attacker_player_id,
      attacker_name: attack.attacker_name,
      origin: attack.origin,
      target: attack.coordinates,
      target_kind: attack.target_kind,
      target_id: attack.target_id,
      strength: attack.troops
        ? attack.troops.reduce((sum, troop) => sum + RankingService.troopValue(troop), 0)
        : (attack.unit_count ?? 0) * SYSTEM_ARMY_POWER_UNIT_VALUE,
      arrive_at: attack.arrive_at,
      seen_at: now,
      is_horde: attack.is_horde,
    }))
  const threats = [
    ...new_threats,
    ...memory.threats,
  ].filter(threat => threat.seen_at >= threat_since)

  // A city or outpost gone without being abandoned: its last attacker took it.
  const abandoned_ids = new Set(memory.abandoned.map(entry => entry.outpost_id))
  const lost = [
    ...Object.keys(memory.city_seen_at).filter(id => !city_ids.includes(id)),
    ...Object.keys(memory.outpost_seen_at).filter(id => !outpost_ids.includes(id) && !abandoned_ids.has(id)),
  ]
  const captors = new Set(lost
    .map(id => threats.find(threat => threat.target_id === id && !threat.is_horde)?.attacker_player_id)
    .filter((id): id is string => Boolean(id)))
  const attackers = new Map<string, SystemPlayerAttackerMemory>()
  for (const threat of threats) {
    if (threat.is_horde || !threat.attacker_player_id) {
      continue
    }
    const previous = attackers.get(threat.attacker_player_id)
    const before = memory.attackers.find(entry => entry.player_id === threat.attacker_player_id)
    attackers.set(threat.attacker_player_id, {
      player_id: threat.attacker_player_id,
      name: threat.attacker_name ?? previous?.name ?? '?',
      attacks: (previous?.attacks ?? 0) + 1,
      last_at: Math.max(previous?.last_at ?? 0, threat.seen_at),
      captured: Boolean(previous?.captured || before?.captured || captors.has(threat.attacker_player_id)),
    })
  }

  // Slice 068 §12.1: each attacker's latest approach route seen from Détection 2, kept 7 days.
  const approach_routes = [
    ...state.incoming
      .filter(attack => !attack.is_horde && attack.attacker_player_id && attack.path && attack.path.length >= 2)
      .filter(attack => !memory.approach_routes.some(route => route.attacker_player_id === attack.attacker_player_id && route.at >= now - gameHoursMs(1)
        && route.target.x === attack.coordinates.x && route.target.y === attack.coordinates.y))
      .map(attack => ({
        attacker_player_id: attack.attacker_player_id as string,
        path: encodePath(attack.path as { x: number, y: number }[]),
        target: {
          x: attack.coordinates.x,
          y: attack.coordinates.y,
        },
        at: now,
      })),
    ...memory.approach_routes,
  ]
    .filter(route => route.at >= threat_since)
    .filter((route, index, all) => all.findIndex(other => other.attacker_player_id === route.attacker_player_id) === index)
  const incoming_ids = new Set(state.incoming.map(attack => attack.id))
  const intercept_attempts = memory.intercept_attempts.filter(attempt => incoming_ids.has(attempt.movement_id))

  const saturated = state.movement_used >= state.movement_limit - 1
  const spy_age = gameHoursMs(SYSTEM_SPY_REPORT_MAX_AGE_HOURS)
  const trade_blocked_since = Object.fromEntries([ ...blocking ].map(resource => [
    resource,
    memory.trade_blocked_since[resource] ?? now,
  ]))

  return {
    ...memory,
    movement_saturated_ticks: saturated ? memory.movement_saturated_ticks + 1 : 0,
    city_seen_at: keepSince(memory.city_seen_at, city_ids, now),
    outpost_seen_at: keepSince(memory.outpost_seen_at, outpost_ids, now),
    outpost_without_gatherer_since: keepSince(memory.outpost_without_gatherer_since, without_gatherer, now),
    threats,
    attackers: [ ...attackers.values() ],
    pacing: state.pacing,
    reserved_city_site: city_site
      ? {
        x: city_site.x,
        y: city_site.y,
        score: city_site.plastic + city_site.mushroom + city_site.water + city_site.solar,
        reserved_at: memory.reserved_city_site?.x === city_site.x && memory.reserved_city_site?.y === city_site.y
          ? memory.reserved_city_site.reserved_at
          : now,
      }
      : null,
    spy_requests: memory.spy_requests.filter(request => now - request.at < spy_age
      && !state.settlements.some(target => target.coordinates.x === request.x
        && target.coordinates.y === request.y
        && target.intel
        && target.intel.recorded_at >= request.at)),
    raids: memory.raids.filter(raid => now - raid.at < gameHoursMs(24)),
    abandoned: memory.abandoned.filter(entry => now - entry.at < gameHoursMs(24 * SYSTEM_THREAT_MEMORY_DAYS)),
    trade_blocked_since,
    approach_routes,
    intercept_attempts,
  }
}

export type SystemStepOutcome = {
  step: AiPlannedStep
  result: 'success' | 'skipped'
  reason?: string
}

/** Memory after the tick: the goals, the decisions, sent spies and raids, abandons and refused claims. */
export function recordTickInMemory({
  memory,
  goals,
  outcomes,
  skipped,
  now,
}: {
  memory: SystemPlayerMemory
  goals: readonly AiGoalPlan[]
  outcomes: readonly SystemStepOutcome[]
  skipped: readonly { goal: string, label: string, reason: string }[]
  now: number
}): SystemPlayerMemory {
  const ambush = goals.find(goal => goal.code === AiGoalCode.AMBUSH)
  let next: SystemPlayerMemory = {
    ...memory,
    // Slice 068 §12.1: the ambush goal looked at the map this tick (not skipped by its hourly cadence).
    last_ambush_check_at: ambush && ambush.reason !== AMBUSH_CADENCE_REASON ? now : memory.last_ambush_check_at,
    goals: goals.map(goal => ({
      code: goal.code,
      priority: goal.priority,
      status: goal.status,
      reason: goal.reason,
      next_step: goal.steps[0]?.label ?? null,
      chain: goal.chain.slice(0, 12),
    })),
  }
  for (const outcome of outcomes) {
    const step = outcome.step.step
    if (outcome.result === 'success' && step.kind === 'spy') {
      next = {
        ...next,
        spy_requests: [
          ...next.spy_requests,
          {
            x: step.destination.x,
            y: step.destination.y,
            at: now,
          },
        ],
      }
    }
    if (outcome.result === 'success' && step.kind === 'attack') {
      next = {
        ...next,
        raids: [
          ...next.raids,
          {
            x: step.destination.x,
            y: step.destination.y,
            at: now,
          },
        ],
      }
    }
    if (outcome.result === 'success' && step.kind === 'abandon') {
      next = {
        ...next,
        abandoned: [
          ...next.abandoned,
          {
            outpost_id: step.outpost_id,
            x: step.at.x,
            y: step.at.y,
            reason: step.reason,
            at: now,
          },
        ],
      }
    }
    if (step.kind === 'intercept') {
      next = {
        ...next,
        intercept_attempts: [
          ...next.intercept_attempts.filter(attempt => attempt.movement_id !== step.target_movement_id || attempt.sent),
          {
            movement_id: step.target_movement_id,
            at: now,
            sent: outcome.result === 'success',
          },
        ],
      }
    }
    if (outcome.result === 'skipped' && step.kind === 'base' && step.purpose === 'claim') {
      next = appendFailedBaseCell(next, step.destination)
    }
  }
  const decisions: SystemPlayerDecisionMemory[] = [
    ...outcomes.map(outcome => ({
      at: now,
      goal: outcome.step.goal,
      label: outcome.step.label,
      result: outcome.result,
      ...(outcome.reason ? { reason: outcome.reason } : {}),
    })),
    ...skipped.slice(0, 10).map(entry => ({
      at: now,
      goal: entry.goal,
      label: entry.label,
      result: 'skipped' as const,
      reason: entry.reason,
    })),
  ]
  return appendDecisions(next, decisions)
}
