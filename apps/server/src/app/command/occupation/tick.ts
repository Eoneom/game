import { Factory } from '#adapter/factory'
import { endOccupation } from '#app/command/occupation/end'
import { writeSabotageReports } from '#app/command/occupation/report'
import { fightRevolt } from '#app/command/occupation/revolt'
import {
  emitOccupationUpdated,
  gameElapsedMs,
  isCombatTroop,
  loadPlace,
  type OccupationAlert,
  readOccupation,
  resistanceAt,
} from '#app/command/occupation/shared'
import { runCommand } from '#command/run'
import { resolveDefaultCombatStrategy } from '#core/combat/value/combat-strategy'
import {
  OCCUPATION_TICK_MS,
  RESISTANCE_ALERT_LEVEL,
  RESISTANCE_MAX,
  SABOTAGE_REPORT_INTERVAL_MS,
} from '#core/occupation/constant'
import type { Occupation } from '#core/occupation/entity'
import {
  combatUnits,
  coverage,
  distributeSabotage,
  garrisonPower,
  sabotageLosses,
} from '#core/occupation/service'
import { EMPTY_BATTLE_RECORD } from '#core/player/battle-record'
import type { TroopCode } from '#core/troop/constant/code'
import { TroopEntity } from '#core/troop/entity'
import { scaleGameDurationMs } from '#shared/game-time-scale'

/** Interval of the `occupation.tick` job: 10 game minutes. */
const occupationTickIntervalMs = (): number => scaleGameDurationMs(OCCUPATION_TICK_MS)

interface OccupationTickResult {
  occupation_id: string
  resistance: number
  sabotaged: number
  outcome: 'held' | 'abandoned' | 'revolt'
}

/**
 * One occupation's tick (§5.1, §5.2), in the caller's transaction: the resistance moves by the elapsed game time at the
 * current coverage, sabotage kills garrison combat units (largest stacks first, carriers spared, the fraction carried
 * over, counted as units lost), a garrison left without combat units is `abandoned`, a full gauge starts the revolt.
 * Alerts: resistance reaching 75, coverage dropping below 1. Every 6 game hours the sabotage losses are reported.
 */
async function tickOccupation(occupation: Occupation, at: number): Promise<OccupationTickResult> {
  const repository = Factory.getRepository()
  const reading = await readOccupation(occupation, at)
  const resistance = resistanceAt({
    occupation,
    growth_per_hour: reading.growth_per_hour,
    at,
  })

  // Sabotage at the resistance the period started with (§5.2).
  const sabotage = sabotageLosses({
    combat_units: reading.garrison_combat_units,
    resistance: occupation.resistance,
    elapsed_ms: gameElapsedMs(at - occupation.resistance_at),
    carry: occupation.sabotage_carry,
  })
  const pending: Partial<Record<TroopCode, number>> = { ...occupation.sabotage_pending }
  let garrison = reading.garrison
  if (sabotage.losses > 0) {
    const taken = distributeSabotage(reading.garrison, sabotage.losses)
    const lost_by_player = new Map<string, number>()
    garrison = []
    for (const [
      index,
      row,
    ] of reading.garrison.entries()) {
      const lost = taken[index]
      if (lost <= 0) {
        garrison.push(row)
        continue
      }
      pending[row.code] = (pending[row.code] ?? 0) + lost
      lost_by_player.set(row.player_id, (lost_by_player.get(row.player_id) ?? 0) + lost)
      if (row.count - lost <= 0) {
        await repository.troop.delete(row.id)
      } else {
        const updated = TroopEntity.create({
          ...row,
          count: row.count - lost,
        })
        await repository.troop.updateOne(updated)
        garrison.push(updated)
      }
    }
    // Sabotage losses count as units lost (054) and credit nobody's military value.
    await repository.player_battle_record.applyDeltas([ ...lost_by_player.entries() ].map(([
      player_id,
      units_lost,
    ]) => ({
      ...EMPTY_BATTLE_RECORD,
      player_id,
      units_lost,
    })))
  }

  const coverage_after = coverage({
    garrison_power: garrisonPower(garrison),
    required_power: reading.required_power,
  })
  const report_due = at - occupation.sabotage_reported_at >= scaleGameDurationMs(SABOTAGE_REPORT_INTERVAL_MS)
  const losses = Object.entries(pending)
    .filter(([ , count ]) => (count ?? 0) > 0)
    .map(([
      code,
      count,
    ]) => ({
      code: code as TroopCode,
      count: count ?? 0,
    }))
  const place = await loadPlace({
    kind: occupation.location_kind,
    id: occupation.location_id,
  })
  if (report_due && losses.length > 0) {
    await writeSabotageReports({
      occupation,
      name: place.name,
      metadata: {
        losses,
        resistance_from: occupation.sabotage_reported_resistance,
        resistance_to: resistance,
        period_start: occupation.sabotage_reported_at,
        period_end: at,
      },
      at,
    })
  }
  const saved: Occupation = {
    ...occupation,
    resistance,
    resistance_at: at,
    sabotage_carry: sabotage.carry,
    sabotage_pending: report_due ? {} : pending,
    sabotage_reported_at: report_due ? at : occupation.sabotage_reported_at,
    sabotage_reported_resistance: report_due ? resistance : occupation.sabotage_reported_resistance,
  }
  await repository.occupation.save(saved)

  if (combatUnits(garrison.filter(isCombatTroop)) === 0) {
    await endOccupation({
      occupation: saved,
      reason: 'abandoned',
      at,
    })
    return {
      occupation_id: occupation.id,
      resistance,
      sabotaged: sabotage.losses,
      outcome: 'abandoned',
    }
  }
  if (resistance >= RESISTANCE_MAX) {
    await fightRevolt({
      occupation: saved,
      strategy: resolveDefaultCombatStrategy(place.default_combat_strategy),
      at,
    })
    return {
      occupation_id: occupation.id,
      resistance,
      sabotaged: sabotage.losses,
      outcome: 'revolt',
    }
  }

  let alert: OccupationAlert | null = null
  if (occupation.resistance < RESISTANCE_ALERT_LEVEL && resistance >= RESISTANCE_ALERT_LEVEL) {
    alert = 'resistance_high'
  } else if (reading.coverage >= 1 && coverage_after < 1) {
    alert = 'coverage_low'
  }
  emitOccupationUpdated({
    occupation: saved,
    name: place.name,
    resistance,
    coverage: coverage_after,
    tribute: saved.tribute,
  })
  if (alert) {
    emitOccupationUpdated({
      occupation: saved,
      name: place.name,
      resistance,
      coverage: coverage_after,
      tribute: saved.tribute,
      alert,
      to: [ occupation.occupier_player_id ],
    })
  }
  return {
    occupation_id: occupation.id,
    resistance,
    sabotaged: sabotage.losses,
    outcome: 'held',
  }
}

/** `occupation.tick`: every open occupation, each in its own transaction (one failure does not stop the others). */
async function tickOccupations({ at }: { at: number }): Promise<OccupationTickResult[]> {
  const logger = Factory.getLogger('app:command:occupation:tick')
  const open = await Factory.getRepository().occupation.listOpen()
  const results: OccupationTickResult[] = []
  for (const candidate of open) {
    try {
      const result = await runCommand('occupation:tick', async () => {
        const occupation = await Factory.getRepository().occupation.findByIdForUpdate(candidate.id)
        if (!occupation || occupation.ended_at !== null) {
          return null
        }
        return tickOccupation(occupation, at)
      }, { pulse: true })
      if (result) {
        results.push(result)
      }
    } catch (err) {
      logger.error('occupation tick failed', {
        occupation_id: candidate.id,
        err,
      })
    }
  }
  return results
}

/** Job `occupation.tick`: the sweep, then the next one 10 game minutes later. */
export async function runOccupationTick({ at }: { at: number }): Promise<void> {
  try {
    await tickOccupations({ at })
  } catch (err) {
    Factory.getLogger('app:command:occupation:tick').error('occupation tick failed', { err })
  } finally {
    await Factory.getJobQueue().scheduleOccupationTick({ execute_at: at + occupationTickIntervalMs() })
  }
}
