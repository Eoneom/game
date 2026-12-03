import { Factory } from '#adapter/factory'
import { AppService } from '#app/service'
import { runCommand } from '#command/run'
import {
  creditMilitaryValue,
  notifyBattleObjectives,
  recordBattleStats,
} from '#app/command/combat/apply-battle-outcomes'
import { createBattleReports } from '#app/command/communication/report/create-battle'
import {
  resolveAttackTarget,
  stacksToBattleStacks,
} from '#app/command/troop/movement/attack-target'
import { notifyIncomingAttack } from '#app/command/troop/movement/create'
import {
  findMovementInFlight,
  isProtectedMovement,
} from '#app/command/troop/movement/intercept'
import { loadMovementTimeline } from '#app/command/troop/movement/timeline'
import {
  dropInterceptionsAimedAt,
  reportMissedInterception,
} from '#app/command/troop/interception'
import {
  closePost,
  emitPostUpdated,
} from '#app/command/troop/post/shared'
import {
  type BattleHauler,
  settleBattleWreckage,
  survivingCarriers,
} from '#app/command/wreckage/battle'
import { effectiveDetection } from '#app/query/world/knowledge'
import { CombatService } from '#core/combat/combat-service'
import {
  BattleEntity,
  type BattleContext,
} from '#core/combat/entity/battle'
import {
  type BattleCasualtyLine,
  type BattleStateJson,
  type CombatModifiers,
  isTroopStack,
} from '#core/combat/type/battle-stack'
import type { ReportBattleEncounter } from '#core/combat/type/report-battle-metadata'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { ReportPerspective } from '#core/combat/value/report-perspective'
import { AppEvent } from '#core/events'
import { SHADE_DETECTION_LEVEL } from '#core/guild/constant/rules'
import { isAttackerWin } from '#core/player/battle-record'
import { RelicModifiers } from '#core/relic/modifiers'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopEntity } from '#core/troop/entity'
import { MovementEntity } from '#core/troop/movement/entity'
import type { MovementTimeline } from '#core/troop/movement/timeline'
import { FIELD_BATTLE_DELAY_MS } from '#core/troop/post/constant'
import type { FieldPost } from '#core/troop/post/entity'
import { FieldPostService } from '#core/troop/post/service'
import { TroopService } from '#core/troop/service'
import type { TroopCount } from '#core/troop/type'
import { TERRAIN_DEFENSE_MULTIPLIER } from '#core/world/constant/terrain'
import type { Coordinates } from '#core/world/value/coordinates'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import { id } from '#shared/identification'
import type { Resource } from '#shared/resource'

const NOTHING: Resource = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

const sameCell = (left: Coordinates, right: Coordinates): boolean => left.x === right.x && left.y === right.y

const total = (resource: Resource): number => resource.plastic + resource.mushroom + resource.plasma + resource.water

/** Ambushes strike every movement but exchange convoys and hordes (§7.2 eligibility, before the faction check). */
const mayBeAmbushed = (movement: MovementEntity): boolean => !isProtectedMovement(movement) && movement.arrive_at !== null

/** Different factions (033 alliances are single-faction, so never an ally). */
async function hostileOwners(mover_id: string, owner_ids: string[]): Promise<Set<string>> {
  const players = await Factory.getRepository().player.listByIds([
    mover_id,
    ...owner_ids,
  ])
  const mover = players.find(player => player.id === mover_id)
  return new Set(players
    .filter(player => mover && player.id !== mover_id && player.faction_code !== mover.faction_code)
    .map(player => player.id))
}

/**
 * The path index of `cell` on the current leg after its anchor (origin and destination excluded), the first
 * occurrence: a path re-entering the cell meets the post once. A job running a little late still finds the cell the
 * movement just crossed; the battle puts it back there (`delayedAt`).
 */
function encounterIndex(timeline: MovementTimeline, cell: Coordinates): number | null {
  const last = timeline.cells.length - 1
  for (let index = Math.max(1, timeline.anchor_index + 1); index < last; index++) {
    if (sameCell(timeline.cells[index], cell)) {
      return index
    }
  }
  return null
}

/**
 * §7.2 step 1, `FieldPort.onMovementPlanned`: the movement's remaining path (origin and destination excluded) against
 * the `ambush` posts in one query; a `field.encounter` job at the entry time of each hostile post's cell.
 */
export async function scheduleEncountersFor({
  movement,
  at,
}: {
  movement: MovementEntity
  at: number
}): Promise<number> {
  if (!mayBeAmbushed(movement)) {
    return 0
  }
  const timeline = await loadMovementTimeline(movement)
  const last = timeline.cells.length - 1
  const ahead = timeline.remaining(at).filter(entry => entry.index < last)
  if (ahead.length === 0) {
    return 0
  }
  const posts = (await Factory.getRepository().field_post.listAmbushesAt(ahead.map(entry => entry.cell)))
    .filter(post => post.player_id !== movement.player_id)
  if (posts.length === 0) {
    return 0
  }
  const hostile = await hostileOwners(movement.player_id, posts.map(post => post.player_id))
  let scheduled = 0
  for (const post of posts) {
    if (!hostile.has(post.player_id)) {
      continue
    }
    const entry = ahead.find(candidate => sameCell(candidate.cell, post.coordinates))
    if (!entry) {
      continue
    }
    await Factory.getJobQueue().scheduleFieldEncounter({
      movement_id: movement.id,
      x: post.coordinates.x,
      y: post.coordinates.y,
      execute_at: Math.max(entry.entry_at, at),
    })
    scheduled++
  }
  return scheduled
}

/**
 * §7.2 step 2: an ambush was set up (a post switched on, an `ambush` arrival). The in-flight movements whose remaining
 * path crosses the cell after now (bounding box first, then the timeline) get a job when they are hostile.
 */
export async function scheduleAmbushScan({
  post,
  at,
}: {
  post: FieldPost
  at: number
}): Promise<number> {
  const repository = Factory.getRepository()
  const movements = (await repository.movement.listInFlight({ at }))
    .filter(movement => movement.player_id !== post.player_id && mayBeAmbushed(movement))
  const near = movements.filter((movement) => {
    const min_x = Math.min(movement.origin.x, movement.destination.x)
    const max_x = Math.max(movement.origin.x, movement.destination.x)
    const min_y = Math.min(movement.origin.y, movement.destination.y)
    const max_y = Math.max(movement.origin.y, movement.destination.y)
    // Paths bend around terrain: a margin keeps detours in.
    const margin = Math.max(max_x - min_x, max_y - min_y) + 2
    return post.coordinates.x >= min_x - margin && post.coordinates.x <= max_x + margin
      && post.coordinates.y >= min_y - margin && post.coordinates.y <= max_y + margin
  })
  if (near.length === 0) {
    return 0
  }
  const hostile = new Set<string>()
  const owner_ids = [ ...new Set(near.map(movement => movement.player_id)) ]
  const players = await repository.player.listByIds([
    post.player_id,
    ...owner_ids,
  ])
  const ambusher = players.find(player => player.id === post.player_id)
  for (const player of players) {
    if (ambusher && player.id !== post.player_id && player.faction_code !== ambusher.faction_code) {
      hostile.add(player.id)
    }
  }
  let scheduled = 0
  for (const movement of near) {
    if (!hostile.has(movement.player_id)) {
      continue
    }
    const timeline = await loadMovementTimeline(movement)
    const last = timeline.cells.length - 1
    const entry = timeline.remaining(at).find(candidate => candidate.index < last && sameCell(candidate.cell, post.coordinates))
    if (!entry) {
      continue
    }
    await Factory.getJobQueue().scheduleFieldEncounter({
      movement_id: movement.id,
      x: post.coordinates.x,
      y: post.coordinates.y,
      execute_at: Math.max(entry.entry_at, at),
    })
    scheduled++
  }
  return scheduled
}

/** The post on `cell` that may strike `movement`: an ambush hostile to it, or an interception aimed at it. */
async function strikingPost(movement: MovementEntity, cell: Coordinates): Promise<FieldPost | null> {
  const posts = (await Factory.getRepository().field_post.listAt([ cell ]))
    .filter(post => post.player_id !== movement.player_id)
  const interception = posts.find(post => post.stance === 'intercept' && post.intercept_movement_id === movement.id)
  if (interception) {
    return interception
  }
  const ambushes = posts.filter(post => post.stance === 'ambush')
  if (ambushes.length === 0) {
    return null
  }
  const hostile = await hostileOwners(movement.player_id, ambushes.map(post => post.player_id))
  return ambushes.find(post => hostile.has(post.player_id)) ?? null
}

/**
 * The `field.encounter` job (§7.2 « At run time »): re-reads the movement (locked) and its timeline; a cell no longer
 * ahead does nothing, a later entry reschedules the job; then the post that may strike, one battle per movement and
 * post, resolved in this transaction (§8). An interception whose target arrives with no post waiting fails with
 * « Trop tard ».
 */
export async function runFieldEncounter({
  movement_id,
  cell,
  at,
}: {
  movement_id: string
  cell: Coordinates
  at: number
}): Promise<void> {
  type Finished = { battle: BattleEntity, attacker_report_id: string, defender_report_id: string }
  let finished: Finished | null = null
  await runCommand('troop:field-encounter', async () => {
    const repository = Factory.getRepository()
    if (!await findMovementInFlight(movement_id, at)) {
      return
    }
    const movement = await repository.movement.getByIdForUpdate(movement_id)
    const timeline = await loadMovementTimeline(movement)
    const index = encounterIndex(timeline, cell)
    if (index === null) {
      return
    }
    const entry_at = timeline.entryAt(index)
    if (entry_at > at) {
      // Delayed by another encounter, or regrouping: the job follows the movement.
      await Factory.getJobQueue().scheduleFieldEncounter({
        movement_id,
        x: cell.x,
        y: cell.y,
        execute_at: entry_at,
      })
      return
    }

    const post = await strikingPost(movement, cell)
    if (!post) {
      await missLateInterceptions(movement, cell, at)
      return
    }
    if (await repository.battle.hasEncounter({
      movement_id,
      post_id: post.id,
    })) {
      return
    }
    const stack = (await repository.troop.listInCell({
      cell_id: post.cell_id,
      player_id: post.player_id,
    })).filter(troop => troop.movement_id === null && troop.count > 0)
    if (FieldPostService.attackProblem(stack) !== null) {
      return
    }
    if (post.stance === 'ambush') {
      // §7.2: an Ombre-only movement only meets an ambusher with Détection 5.
      const movement_troops = await repository.troop.listByMovement({ movement_id })
      if (FieldPostService.isShadeOnly(movement_troops) && await effectiveDetection(post.player_id) < SHADE_DETECTION_LEVEL) {
        return
      }
    }
    finished = await resolveFieldBattle({
      movement,
      post,
      stack,
      timeline,
      index,
      at,
      context: post.stance === 'intercept' ? 'interception' : 'ambush',
    })
  })

  const done = finished as Finished | null
  if (done) {
    const event_bus = Factory.getEventBus()
    event_bus.emit(AppEvent.BattleFinished, {
      player_id: done.battle.attacker_player_id,
      report_id: done.attacker_report_id,
      perspective: ReportPerspective.ATTACKER,
      winner: done.battle.winner ?? BattleWinner.DRAW,
    })
    event_bus.emit(AppEvent.BattleFinished, {
      player_id: done.battle.defender_player_id,
      report_id: done.defender_report_id,
      perspective: ReportPerspective.DEFENDER,
      winner: done.battle.winner ?? BattleWinner.DRAW,
    })
  }
}

/** §6.5 « Trop tard »: interceptors still on their way to this cell when the target enters it. */
async function missLateInterceptions(movement: MovementEntity, cell: Coordinates, at: number): Promise<void> {
  const repository = Factory.getRepository()
  const late = (await repository.movement.listByTarget({ target_movement_id: movement.id }))
    .filter(interceptor => sameCell(interceptor.destination, cell))
  for (const interceptor of late) {
    await repository.movement.updateOne(MovementEntity.create({
      ...interceptor,
      target_movement_id: null,
    }))
    await reportMissedInterception({
      player_id: interceptor.player_id,
      target_owner_player_id: movement.player_id,
      outcome: 'too_late',
      coordinates: cell,
      movement_id: interceptor.id,
      post_id: null,
      at,
    })
  }
}

/** Battle stacks of the side's own troops minus the dead, per code (the survivors). */
const survivorsOf = (stacks: BattleStateJson['attacker_stacks']): TroopCount[] => stacks
  .filter(isTroopStack)
  .filter(stack => stack.count > 0 && !stack.player_id)
  .map(stack => ({
    code: stack.code,
    count: stack.count,
  }))

/** Rewrites a group of troop rows to the surviving counts, per code; rows of dead codes are deleted. */
async function writeSurvivors(rows: TroopEntity[], survivors: TroopCount[]): Promise<void> {
  const repository = Factory.getRepository()
  const left = new Map(survivors.map(entry => [
    entry.code,
    entry.count,
  ]))
  for (const row of rows) {
    const keep = Math.min(row.count, left.get(row.code) ?? 0)
    left.set(row.code, (left.get(row.code) ?? 0) - keep)
    if (keep <= 0) {
      await repository.troop.delete(row.id)
    } else if (keep !== row.count) {
      await repository.troop.updateOne(TroopEntity.create({
        ...row,
        count: keep,
      }))
    }
  }
}

const lostBetween = (before: TroopEntity[], after: TroopCount[]): TroopCount[] => {
  const by_code = new Map<string, number>()
  for (const row of before) {
    by_code.set(row.code, (by_code.get(row.code) ?? 0) + row.count)
  }
  return [ ...by_code.entries() ].flatMap(([
    code,
    count,
  ]) => {
    const lost = count - (after.find(entry => entry.code === code)?.count ?? 0)
    return lost > 0 ? [ {
      code: code as TroopCount['code'],
      count: lost,
    } ] : []
  })
}

/**
 * A field battle (§8) in the caller's transaction: the post's owner attacks with its stack and strategy, the cell's
 * terrain on its side; the movement defends with its strategy or `balanced`. Five rounds of 024 at once, then the
 * outcomes of §8.2: a wiped movement ends and its cargo is looted (100 % up to capacity, then 048 haul, the rest
 * wreckage, water lost); survivors continue after `FIELD_BATTLE_DELAY_MS`.
 */
async function resolveFieldBattle({
  movement,
  post,
  stack,
  timeline,
  index,
  at,
  context,
}: {
  movement: MovementEntity
  post: FieldPost
  stack: TroopEntity[]
  timeline: MovementTimeline
  index: number
  at: number
  context: Exclude<BattleContext, 'attack'>
}): Promise<{ battle: BattleEntity, attacker_report_id: string, defender_report_id: string }> {
  const repository = Factory.getRepository()
  const job_queue = Factory.getJobQueue()
  const cell = await repository.cell.getCell({ coordinates: post.coordinates })
  const movement_troops = (await repository.troop.listByMovement({ movement_id: movement.id })).filter(troop => troop.count > 0)

  const [
    attacker_arsenal,
    defender_arsenal,
    attacker_relics,
    defender_relics,
    attacker_logistics,
    defender_logistics,
  ] = await Promise.all([
    AppService.getCombatModifiers({ player_id: post.player_id }),
    AppService.getCombatModifiers({ player_id: movement.player_id }),
    AppService.getRelicEffects({ player_id: post.player_id }),
    AppService.getRelicEffects({ player_id: movement.player_id }),
    AppService.getLogisticsModifier({ player_id: post.player_id }),
    AppService.getLogisticsModifier({ player_id: movement.player_id }),
  ])
  const attacker_always = RelicModifiers.alwaysCombat(attacker_relics)
  const defender_always = RelicModifiers.alwaysCombat(defender_relics)
  // §8.1: the post chose and holds the ground, so the terrain of the cell is on its side.
  const terrain = TERRAIN_DEFENSE_MULTIPLIER[cell.terrain] ?? 1
  const attacker_modifiers: CombatModifiers = {
    ...attacker_arsenal,
    attack: attacker_arsenal.attack * attacker_always.attack,
    life: attacker_arsenal.life * attacker_always.life,
    ...(terrain !== 1 ? { terrain } : {}),
  }
  const defender_modifiers: CombatModifiers = {
    ...defender_arsenal,
    attack: defender_arsenal.attack * defender_always.attack,
    life: defender_arsenal.life * defender_always.life,
  }
  const attacker_strategy = post.combat_strategy ?? CombatStrategy.BALANCED
  const defender_strategy = movement.combat_strategy ?? CombatStrategy.BALANCED
  const attacker_start = stacksToBattleStacks(stack)
  const defender_start = stacksToBattleStacks(movement_troops)
  const simulation = CombatService.simulateBattle({
    attacker_stacks: attacker_start,
    defender_stacks: defender_start,
    attacker_strategy,
    defender_strategy,
    attacker_modifiers,
    defender_modifiers,
  })
  const winner = simulation.winner ?? BattleWinner.DRAW
  let attacker_losses: BattleCasualtyLine[] = []
  let defender_losses: BattleCasualtyLine[] = []
  for (const summary of simulation.round_summaries) {
    attacker_losses = CombatService.mergeCumulativeLosses(attacker_losses, summary.attacker_losses)
    defender_losses = CombatService.mergeCumulativeLosses(defender_losses, summary.defender_losses)
  }
  const state_json: BattleStateJson = {
    attacker_stacks: simulation.final_attacker_stacks,
    defender_stacks: simulation.final_defender_stacks,
    attacker_origin: post.coordinates,
    cumulative_attacker_losses: attacker_losses,
    cumulative_defender_losses: defender_losses,
    attacker_modifiers,
    defender_modifiers,
    terrain: cell.terrain,
  }
  const battle = BattleEntity.create({
    id: id(),
    movement_id: movement.id,
    attacker_player_id: post.player_id,
    defender_player_id: movement.player_id,
    cell_id: cell.id,
    target_kind: BattleTargetKind.MOVEMENT,
    target_id: null,
    attacker_strategy,
    defender_strategy,
    current_round: simulation.round_summaries.length,
    status: 'finished',
    winner,
    state_json,
    round_summaries: simulation.round_summaries,
    started_at: at,
    finished_at: at,
    context,
    post_id: post.id,
  })
  await repository.battle.create(battle)

  const attacker_wins = isAttackerWin({
    winner,
    attacker_stacks: simulation.final_attacker_stacks,
  })
  const post_survivors = survivorsOf(simulation.final_attacker_stacks)
  const movement_survivors = attacker_wins ? [] : survivorsOf(simulation.final_defender_stacks)
  const movement_wiped = movement_survivors.length === 0
  const cargo = movement.resources

  // Loot (§8.2 attacker win): the post's surviving carriers take the cargo, then haul wreckage with what is left.
  let loot: Resource = { ...NOTHING }
  let spilled: Resource = { ...NOTHING }
  let hauler: BattleHauler | null = null
  if (attacker_wins) {
    const capacity = TroopService.getTotalTransportCapacity({
      troops: survivingCarriers(simulation.final_attacker_stacks),
      carrier_capacity_multiplier: attacker_logistics.transport_capacity,
    })
    const looted = FieldPostService.lootCargo(cargo, capacity)
    loot = looted.loot
    spilled = looted.left
    const free_capacity = capacity - total(loot)
    hauler = free_capacity > 0
      ? {
        side: 'attacker',
        player_id: post.player_id,
        free_capacity,
        delivery: { kind: 'return_trip' },
      }
      : null
  } else if (movement_wiped) {
    // A mutual wipe: nobody carries the goods.
    spilled = { ...cargo }
  } else if (winner === BattleWinner.DEFENDER) {
    // 048 winner haul into the movement's cargo, with the carriers' free capacity.
    const capacity = TroopService.getTotalTransportCapacity({
      troops: survivingCarriers(simulation.final_defender_stacks),
      carrier_capacity_multiplier: defender_logistics.transport_capacity,
    })
    const free_capacity = capacity - TroopService.getTransportLoad({ resources: cargo })
    hauler = free_capacity > 0
      ? {
        side: 'defender',
        player_id: movement.player_id,
        free_capacity,
        delivery: { kind: 'return_trip' },
      }
      : null
  }
  const wreckage = await settleBattleWreckage({
    battle,
    attacker_wins,
    regrown_defenses: [],
    hauler,
    cell_id: cell.id,
    finished_at: at,
    spilled_cargo: {
      plastic: spilled.plastic,
      mushroom: spilled.mushroom,
      plasma: spilled.plasma,
    },
  })
  const hauled = wreckage.hauled

  // The post (attacker side).
  await writeSurvivors(stack, post_survivors)
  let post_after: FieldPost | null = null
  if (post_survivors.length === 0) {
    await closePost({
      post,
      event: 'lost',
      at,
    })
  } else {
    // §8.2: an ambush keeps its stance unless beaten; an interception post becomes a halt (§6.4).
    const keeps_ambush = post.stance === 'ambush' && winner !== BattleWinner.DEFENDER
    post_after = {
      ...FieldPostService.withStance(post, keeps_ambush ? 'ambush' : 'hold', keeps_ambush ? post.combat_strategy : null),
      kind: post.kind,
      cargo: attacker_wins
        ? FieldPostService.addCargo(post.cargo, {
          plastic: loot.plastic + hauled.plastic,
          mushroom: loot.mushroom + hauled.mushroom,
          plasma: loot.plasma + hauled.plasma,
          water: loot.water,
        })
        : post.cargo,
    }
    await repository.field_post.save(post_after)
  }

  // The movement (defender side).
  const delay_ms = scaleGameDurationMs(FIELD_BATTLE_DELAY_MS)
  const lost = lostBetween(movement_troops, movement_survivors)
  if (movement_wiped) {
    await Promise.all(movement_troops.map(troop => repository.troop.delete(troop.id)))
    await repository.movement.delete(movement.id)
  } else {
    await writeSurvivors(movement_troops, movement_survivors)
    const leg = timeline.delayedAt({
      index,
      ended_at: at,
      delay_ms,
    })
    await repository.movement.updateOne(MovementEntity.create({
      ...movement,
      ...leg,
      resources: winner === BattleWinner.DEFENDER
        ? {
          plastic: cargo.plastic + hauled.plastic,
          mushroom: cargo.mushroom + hauled.mushroom,
          plasma: cargo.plasma + hauled.plasma,
          water: cargo.water,
        }
        : cargo,
    }))
  }

  await creditMilitaryValue({
    battle,
    attacker_wins,
  })
  const deltas = await recordBattleStats({
    battle,
    attacker_wins,
    occupied: false,
    loot,
  })
  await notifyBattleObjectives(deltas)
  if (attacker_wins) {
    await Factory.getObjectiveRecorder().count({
      player_id: post.player_id,
      counter: 'field_encounters_won',
    })
  }

  // §8.4 side effects: routes, guild deliveries, interceptions aimed at a movement that ended.
  if (movement.route_id && lost.length > 0) {
    await Factory.getResourceRoutePort().onTripLosses({
      movement,
      lost,
      wiped: movement_wiped,
      at,
    })
  }
  if (movement_wiped) {
    await Factory.getGuildPort().onDeliveryLost({
      player_id: movement.player_id,
      movement_id: movement.id,
      at,
    })
    await dropInterceptionsAimedAt({
      target: movement,
      at,
    })
  }

  const encounter: ReportBattleEncounter = {
    movement_action: movement.action,
    movement_continued: !movement_wiped,
    delay_ms: movement_wiped ? 0 : delay_ms,
    cargo_looted: loot,
    cargo_wrecked: {
      plastic: spilled.plastic,
      mushroom: spilled.mushroom,
      plasma: spilled.plasma,
      water: 0,
    },
  }
  const reports = await createBattleReports({
    // Both reports: the movement's origin, and the encounter cell as destination (§10).
    battle,
    movement: MovementEntity.create({
      ...movement,
      destination: post.coordinates,
    }),
    outcome: {
      occupied: false,
      destroyed_temp_outpost: false,
      loot_applied: total(loot) > 0,
      attacker_retreated: false,
    },
    loot,
    wreckage,
    encounter,
    finished_at: at,
  })

  if (post_after) {
    emitPostUpdated({
      post: post_after,
      event: 'arrived',
      report_id: reports.attacker_report_id,
      vision_changed: false,
      member_ids: [ post.player_id ],
    })
  }
  const new_arrive_at = movement_wiped ? null : at + delay_ms + Math.max(0, (movement.arrive_at ?? at) - timeline.entryAt(index))
  Factory.afterCommit(() => {
    Factory.getEventBus().emit(AppEvent.TroopMovementUpdated, {
      player_id: movement.player_id,
      movement_id: movement.id,
      event: movement_wiped ? 'removed' : 'delayed',
    })
  })
  if (movement_wiped) {
    await job_queue.cancelTroopMovementFinish({ movement_id: movement.id })
  } else if (new_arrive_at !== null) {
    await job_queue.cancelTroopMovementFinish({ movement_id: movement.id })
    await job_queue.scheduleTroopMovementFinish({
      player_id: movement.player_id,
      movement_id: movement.id,
      execute_at: new_arrive_at,
    })
    // §8.3: a delayed attack's defender sees the new ETA (030 rules).
    if (movement.action === MovementAction.ATTACK && !movement.concealed) {
      await notifyDelayedAttack(movement, new_arrive_at)
    }
  }
  return {
    battle,
    attacker_report_id: reports.attacker_report_id,
    defender_report_id: reports.defender_report_id,
  }
}

async function notifyDelayedAttack(movement: MovementEntity, arrive_at: number): Promise<void> {
  try {
    const attacker = await Factory.getRepository().player.get(movement.player_id)
    const target = await resolveAttackTarget({
      attacker_player_id: movement.player_id,
      attacker_faction_code: attacker.faction_code,
      destination: movement.destination,
    })
    await notifyIncomingAttack({
      defender_player_id: target.defender_player_id,
      target_city_id: target.target_kind === BattleTargetKind.CITY ? target.target_id : null,
      movement_id: movement.id,
      arrive_at,
      coordinates: movement.destination,
    })
  } catch {
    // The target changed hands or vanished: the arrival resolves it as usual.
  }
}
