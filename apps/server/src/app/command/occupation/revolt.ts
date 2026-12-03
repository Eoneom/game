import { Factory } from '#adapter/factory'
import { AppService } from '#app/service'
import {
  creditMilitaryValue,
  notifyBattleObjectives,
  recordBattleStats,
} from '#app/command/combat/apply-battle-outcomes'
import { createBattleReports } from '#app/command/communication/report/create-battle'
import { endOccupation } from '#app/command/occupation/end'
import {
  emitOccupationUpdated,
  loadPlace,
  readOccupation,
  resistanceAt,
} from '#app/command/occupation/shared'
import { mergeIntoCell } from '#app/command/troop/post/merge'
import { createTripHome } from '#app/command/troop/movement/shared'
import { CombatService } from '#core/combat/combat-service'
import { BattleEntity } from '#core/combat/entity/battle'
import {
  type BattleCasualtyLine,
  type BattleStack,
  type BattleStateJson,
  type CombatModifiers,
  isMilitiaStack,
  isTroopStack,
} from '#core/combat/type/battle-stack'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { BattleWinner } from '#core/combat/value/battle-winner'
import type { CombatStrategy } from '#core/combat/value/combat-strategy'
import { ReportPerspective } from '#core/combat/value/report-perspective'
import { AppEvent } from '#core/events'
import {
  type OccupationEndReason,
  REVOLT_COOLDOWN_MS,
  REVOLT_DRAW_RESISTANCE,
  REVOLT_LOSS_RESISTANCE,
} from '#core/occupation/constant'
import type { Occupation } from '#core/occupation/entity'
import {
  clampResistance,
  insurgentMilitia,
} from '#core/occupation/service'
import { RelicModifiers } from '#core/relic/modifiers'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopEntity } from '#core/troop/entity'
import { MovementEntity } from '#core/troop/movement/entity'
import { id } from '#shared/identification'

const NOTHING = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

/** A liberation attack (§5.4): the arriving movement and its troops join the insurgents. */
interface RevoltLiberation {
  movement: MovementEntity
  troops: TroopEntity[]
}

interface RevoltOutcome {
  battle: BattleEntity
  insurgents_won: boolean
  ended: OccupationEndReason | null
  resistance_after: number
  cooldown_until: number | null
}

const key = (player_id: string, code: string): string => `${player_id}:${code}`

/** Battle stacks of `rows` per owner and code; the owner `untagged` carries no `player_id` (the side's own player). */
function stacksOf(rows: TroopEntity[], untagged: string): BattleStack[] {
  const counts = new Map<string, { player_id: string, code: TroopEntity['code'], count: number }>()
  for (const row of rows) {
    if (row.count <= 0) {
      continue
    }
    const entry = counts.get(key(row.player_id, row.code)) ?? {
      player_id: row.player_id,
      code: row.code,
      count: 0,
    }
    entry.count += row.count
    counts.set(key(row.player_id, row.code), entry)
  }
  return [ ...counts.values() ].map(entry => ({
    code: entry.code,
    count: entry.count,
    ...(entry.player_id === untagged ? {} : { player_id: entry.player_id }),
  }))
}

/** Survivors per owner and code from the final stacks of a side. */
function survivorsOf(stacks: BattleStack[], untagged: string): Map<string, number> {
  const left = new Map<string, number>()
  for (const stack of stacks) {
    if (!isTroopStack(stack) || stack.count <= 0) {
      continue
    }
    const owner = stack.player_id ?? untagged
    left.set(key(owner, stack.code), (left.get(key(owner, stack.code)) ?? 0) + stack.count)
  }
  return left
}

/**
 * Rewrites rows to the survivors in place (the ids stay: a recruitment in progress points at its row). Rows left
 * empty are deleted, except `keep_empty` ones (the owner's roster rows in their own place).
 */
async function writeSurvivorsInPlace({
  rows,
  survivors,
  keep_empty = () => false,
}: {
  rows: TroopEntity[]
  survivors: Map<string, number>
  keep_empty?: (row: TroopEntity) => boolean
}): Promise<TroopEntity[]> {
  const repository = Factory.getRepository()
  const left = new Map(survivors)
  const kept: TroopEntity[] = []
  for (const row of rows) {
    const k = key(row.player_id, row.code)
    const keep = Math.min(row.count, left.get(k) ?? 0)
    left.set(k, (left.get(k) ?? 0) - keep)
    if (keep === row.count) {
      if (keep > 0) {
        kept.push(row)
      }
      continue
    }
    if (keep <= 0 && !keep_empty(row)) {
      await repository.troop.delete(row.id)
      continue
    }
    const updated = TroopEntity.create({
      ...row,
      count: keep,
    })
    await repository.troop.updateOne(updated)
    if (keep > 0) {
      kept.push(updated)
    }
  }
  return kept
}

async function sideModifiers(player_id: string): Promise<CombatModifiers> {
  const [
    arsenal,
    relics,
  ] = await Promise.all([
    AppService.getCombatModifiers({ player_id }),
    AppService.getRelicEffects({ player_id }),
  ])
  const always = RelicModifiers.alwaysCombat(relics)
  // Street fighting (§5.3): no terrain, no fortification on either side.
  return {
    ...arsenal,
    attack: arsenal.attack * always.attack,
    life: arsenal.life * always.life,
  }
}

const sumLosses = (summaries: { attacker_losses: BattleCasualtyLine[], defender_losses: BattleCasualtyLine[] }[]) => {
  let attacker: BattleCasualtyLine[] = []
  let defender: BattleCasualtyLine[] = []
  for (const summary of summaries) {
    attacker = CombatService.mergeCumulativeLosses(attacker, summary.attacker_losses)
    defender = CombatService.mergeCumulativeLosses(defender, summary.defender_losses)
  }
  return {
    attacker,
    defender,
  }
}

/**
 * A revolt (§5.3), or a liberation attack fought as one (§5.4), resolved at once in the caller's transaction.
 * Insurgents (attacker side): the militia × (1 + resistance / 100), the owner's hidden combat units, and the arriving
 * army of a liberation. Garrison (defender side): every garrison stack, the occupier's allies included, with the
 * occupation's strategy. No terrain, no fortification. Win: the occupation ends (`revolt` / `liberated`). Draw: −20
 * resistance; loss: −40; both a 12 h cooldown. Every participant gets the battle report.
 */
export async function fightRevolt({
  occupation,
  strategy,
  liberation = null,
  at,
}: {
  occupation: Occupation
  strategy: CombatStrategy
  liberation?: RevoltLiberation | null
  at: number
}): Promise<RevoltOutcome> {
  const repository = Factory.getRepository()
  const ref = {
    kind: occupation.location_kind,
    id: occupation.location_id,
  }
  const place = await loadPlace(ref)
  const reading = await readOccupation(occupation, at)
  const resistance = resistanceAt({
    occupation,
    growth_per_hour: reading.growth_per_hour,
    at,
  })
  const attacker_player_id = liberation?.movement.player_id ?? occupation.owner_player_id
  const boosted = insurgentMilitia({
    militia: reading.militia,
    resistance,
  })
  const liberation_troops = liberation?.troops.filter(troop => troop.count > 0) ?? []

  const attacker_start: BattleStack[] = [
    ...(boosted > 0
      ? [ {
        kind: 'militia' as const,
        count: boosted,
      } ]
      : []),
    ...stacksOf(reading.hidden, attacker_player_id),
    ...stacksOf(liberation_troops, attacker_player_id),
  ]
  const defender_start = stacksOf(reading.garrison, occupation.occupier_player_id)
  const ally_ids = [ ...new Set(reading.garrison.map(row => row.player_id)) ].filter(player_id => player_id !== occupation.occupier_player_id)

  const [
    attacker_modifiers,
    defender_modifiers,
    ...ally_modifiers
  ] = await Promise.all([
    sideModifiers(attacker_player_id),
    sideModifiers(occupation.occupier_player_id),
    ...ally_ids.map(sideModifiers),
  ])
  const defender_owner_modifiers = ally_ids.length > 0
    ? Object.fromEntries(ally_ids.map((player_id, index) => [
      player_id,
      ally_modifiers[index],
    ]))
    : undefined

  const simulation = CombatService.simulateBattle({
    attacker_stacks: attacker_start,
    defender_stacks: defender_start,
    attacker_strategy: strategy,
    defender_strategy: occupation.combat_strategy,
    attacker_modifiers,
    defender_modifiers,
    defender_owner_modifiers,
  })
  const winner = simulation.winner ?? BattleWinner.DRAW
  const losses = sumLosses(simulation.round_summaries)
  const state_json: BattleStateJson = {
    attacker_stacks: simulation.final_attacker_stacks,
    defender_stacks: simulation.final_defender_stacks,
    attacker_origin: liberation?.movement.origin ?? place.coordinates,
    cumulative_attacker_losses: losses.attacker,
    cumulative_defender_losses: losses.defender,
    attacker_modifiers,
    defender_modifiers,
    ...(defender_owner_modifiers ? { defender_owner_modifiers } : {}),
    occupation_id: occupation.id,
    militia_start: boosted,
  }
  const context = liberation ? 'liberation' : 'revolt'
  const battle = BattleEntity.create({
    id: id(),
    movement_id: liberation?.movement.id ?? id(),
    attacker_player_id,
    defender_player_id: occupation.occupier_player_id,
    cell_id: occupation.cell_id,
    target_kind: occupation.location_kind === 'city' ? BattleTargetKind.CITY : BattleTargetKind.OUTPOST,
    target_id: occupation.location_id,
    attacker_strategy: strategy,
    defender_strategy: occupation.combat_strategy,
    current_round: simulation.round_summaries.length,
    status: 'finished',
    winner,
    state_json,
    round_summaries: simulation.round_summaries,
    started_at: at,
    finished_at: at,
    context,
  })
  await repository.battle.create(battle)

  // The militia written back without its boost (§1.3: it regrows from there).
  const militia_left = simulation.final_attacker_stacks.filter(isMilitiaStack).reduce((sum, stack) => sum + stack.count, 0)
  if (boosted > 0) {
    const boost = boosted / Math.max(1, reading.militia)
    await repository.occupation.saveMilitia({
      ...ref,
      state: {
        count: Math.min(reading.militia, Math.floor(militia_left / boost + 1e-9)),
        updated_at: at,
      },
    })
  }

  // Survivors: hidden units and the garrison in place, the arriving army handled below.
  const insurgent_left = survivorsOf(simulation.final_attacker_stacks, attacker_player_id)
  await writeSurvivorsInPlace({
    rows: reading.hidden,
    survivors: insurgent_left,
    keep_empty: row => row.player_id === occupation.owner_player_id,
  })
  for (const row of reading.hidden) {
    const k = key(row.player_id, row.code)
    insurgent_left.set(k, Math.max(0, (insurgent_left.get(k) ?? 0) - row.count))
  }
  await writeSurvivorsInPlace({
    rows: reading.garrison,
    survivors: survivorsOf(simulation.final_defender_stacks, occupation.occupier_player_id),
  })

  const insurgents_won = winner === BattleWinner.ATTACKER
  if (liberation) {
    const kept = await writeSurvivorsInPlace({
      rows: liberation_troops,
      survivors: insurgent_left,
    })
    await repository.movement.delete(liberation.movement.id)
    if (kept.length > 0) {
      if (insurgents_won && liberation.movement.player_id === occupation.owner_player_id) {
        // The owner's army is home.
        await mergeIntoCell({
          player_id: occupation.owner_player_id,
          cell_id: occupation.cell_id,
          incoming: kept,
        })
      } else {
        // A helper goes home after a win; every arriving army retreats after a draw or a loss.
        await createTripHome({
          player_id: liberation.movement.player_id,
          from: place.coordinates,
          home: liberation.movement.origin,
          troops: kept,
          start_at: at,
          resources: liberation.movement.resources,
          schedule: 'always',
        })
      }
    }
  }

  // Players on the insurgent side: the owner always (militia, hidden units), the liberator.
  const insurgent_ids = [ ...new Set([
    occupation.owner_player_id,
    attacker_player_id,
  ]) ]

  let ended: OccupationEndReason | null = null
  let resistance_after = resistance
  let cooldown_until: number | null = occupation.revolt_cooldown_until
  if (insurgents_won) {
    ended = liberation ? 'liberated' : 'revolt'
    resistance_after = 0
    for (const player_id of insurgent_ids) {
      await Factory.getObjectiveRecorder().count({
        player_id,
        counter: 'liberations',
      })
    }
  } else {
    resistance_after = clampResistance(resistance + (winner === BattleWinner.DRAW ? REVOLT_DRAW_RESISTANCE : REVOLT_LOSS_RESISTANCE))
    cooldown_until = at + REVOLT_COOLDOWN_MS
    const saved: Occupation = {
      ...occupation,
      resistance: resistance_after,
      resistance_at: at,
      revolt_cooldown_until: cooldown_until,
    }
    await repository.occupation.save(saved)
  }

  await creditMilitaryValue({
    battle,
    attacker_wins: insurgents_won,
    survivors_kept: true,
  })
  const deltas = await recordBattleStats({
    battle,
    attacker_wins: insurgents_won,
    occupied: false,
    loot: { ...NOTHING },
    survivors_kept: true,
  })
  await notifyBattleObjectives(deltas)

  const report_movement = liberation?.movement ?? MovementEntity.create({
    id: battle.movement_id,
    player_id: occupation.owner_player_id,
    action: MovementAction.ATTACK,
    origin: place.coordinates,
    destination: place.coordinates,
    started_at: at,
    arrive_at: at,
  })
  const reports = await createBattleReports({
    battle,
    movement: report_movement,
    outcome: {
      occupied: false,
      destroyed_temp_outpost: false,
      loot_applied: false,
      attacker_retreated: Boolean(liberation) && !insurgents_won,
      occupation: {
        mode: null,
        occupation_id: occupation.id,
        ...(ended ? { ended } : {}),
        resistance_after,
        cooldown_until: insurgents_won ? null : cooldown_until,
      },
    },
    loot: { ...NOTHING },
    attacker_helpers: insurgent_ids,
    finished_at: at,
  })

  if (ended) {
    await endOccupation({
      occupation,
      reason: ended,
      at,
      battle_id: battle.id,
    })
  } else {
    emitOccupationUpdated({
      occupation: {
        ...occupation,
        resistance: resistance_after,
      },
      name: place.name,
      resistance: resistance_after,
      coverage: null,
      tribute: occupation.tribute,
    })
  }
  // §9 radio: the occupier hears of the revolt or the liberation; both get the battle report.
  emitOccupationUpdated({
    occupation,
    name: place.name,
    resistance: resistance_after,
    coverage: null,
    tribute: occupation.tribute,
    alert: liberation ? 'liberation' : 'revolt',
    to: [ occupation.occupier_player_id ],
  })
  Factory.afterCommit(() => {
    const event_bus = Factory.getEventBus()
    event_bus.emit(AppEvent.BattleFinished, {
      player_id: battle.attacker_player_id,
      report_id: reports.attacker_report_id,
      perspective: ReportPerspective.ATTACKER,
      winner,
    })
    event_bus.emit(AppEvent.BattleFinished, {
      player_id: battle.defender_player_id,
      report_id: reports.defender_report_id,
      perspective: ReportPerspective.DEFENDER,
      winner,
    })
    for (const entry of reports.helper_reports ?? []) {
      event_bus.emit(AppEvent.BattleFinished, {
        player_id: entry.player_id,
        report_id: entry.report_id,
        perspective: ReportPerspective.ATTACKER,
        winner,
      })
    }
    for (const entry of reports.reinforcement_reports) {
      event_bus.emit(AppEvent.BattleFinished, {
        player_id: entry.player_id,
        report_id: entry.report_id,
        perspective: ReportPerspective.REINFORCEMENT,
        winner,
      })
    }
  })

  return {
    battle,
    insurgents_won,
    ended,
    resistance_after,
    cooldown_until: insurgents_won ? null : cooldown_until,
  }
}
