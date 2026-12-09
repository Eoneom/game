import { Factory } from '#app/factory'
import { AppService } from '#app/service'
import { runCommand } from '#command/run'
import { resolveAttackTarget } from '#app/command/troop/movement/attack-target'
import { notifyIncomingAttack } from '#app/command/troop/movement/create'
import {
  planInterception,
  type PlannedInterception,
  resolveInterceptTarget,
} from '#app/command/troop/movement/intercept'
import {
  loadPathKnowledge,
  planMovementRoute,
} from '#app/command/troop/movement/route'
import { createTripHome } from '#app/command/troop/movement/shared'
import {
  departureSpeed,
  durationOf,
} from '#app/command/troop/movement/speed'
import { loadMovementTimeline } from '#app/command/troop/movement/timeline'
import {
  isOwnSettlement,
  validateMovementOrder,
} from '#app/command/troop/movement/validate'
import { dropInterceptionsAimedAt } from '#app/command/troop/interception'
import { placeOnField } from '#app/command/troop/post/merge'
import { nearestHome } from '#app/command/troop/post/shared'
import { CombatError } from '#core/combat/error'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import type { CombatStrategy } from '#core/combat/value/combat-strategy'
import { AppEvent } from '#core/events'
import type { Stance } from '#core/expedition/constant/stance'
import { DETECTION_LEVEL_ALERT } from '#core/intel/service'
import { TechnologyCode } from '#core/technology/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopError } from '#core/troop/error'
import { InterceptError } from '#core/troop/interception/error'
import {
  MovementEntity,
  type MovementControlBlocker,
} from '#core/troop/movement/entity'
import { MovementTimeline } from '#core/troop/movement/timeline'
import {
  type FieldPostResume,
  REDIRECT_REGROUP_MS,
} from '#core/troop/post/constant'
import { FieldPostService } from '#core/troop/post/service'
import { TroopService } from '#core/troop/service'
import { scoutRevealRadius } from '#core/world/fog/constant'
import { discCells } from '#core/world/fog/vision'
import { decodePath } from '#core/world/path/encoding'
import type { Coordinates } from '#core/world/value/coordinates'
import { WreckageSource } from '#core/wreckage/type'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import { now } from '#shared/time'

/** What the movements page shows for « Halte » and « Modifier » (slice 068 §3.1). */
export interface MovementControls {
  can_halt: boolean
  can_redirect: boolean
  reason: MovementControlBlocker | null
}

/** `movement:control-not-allowed` with the reason as `detail` (sent by the error middleware). */
const controlRefused = (reason: MovementControlBlocker): Error => Object.assign(new Error(TroopError.MOVEMENT_CONTROL_NOT_ALLOWED), { detail: reason })

/**
 * Why the movement may be neither halted nor redirected (§3.1), or `null`: the entity's own rules (exchange, horde,
 * waiting expedition, terraform), an attack in battle, a guild delivery, another owner.
 */
export async function controlBlockerOf(movement: MovementEntity, player_id: string): Promise<MovementControlBlocker | null> {
  if (!movement.isOwnedBy(player_id)) {
    return 'not_owner'
  }
  const own = movement.controlBlocker()
  if (own) {
    return own
  }
  if (movement.action === MovementAction.ATTACK && await Factory.getRepository().battle.getByMovementId(movement.id)) {
    return 'in_battle'
  }
  if (await Factory.getGuildPort().isDelivery({
    player_id,
    movement_id: movement.id,
  })) {
    return 'guild_delivery'
  }
  return null
}

export async function movementControls(movement: MovementEntity, player_id: string): Promise<MovementControls> {
  const reason = await controlBlockerOf(movement, player_id)
  return {
    can_halt: reason === null,
    can_redirect: reason === null,
    reason,
  }
}

/** The player's movement still under way, locked; every §3.1 refusal. */
async function getControllable({
  player_id,
  movement_id,
  at,
}: {
  player_id: string
  movement_id: string
  at: number
}): Promise<MovementEntity> {
  const movement = await Factory.getRepository().movement.getByIdForUpdate(movement_id)
  if (!movement.isOwnedBy(player_id)) {
    throw new Error(TroopError.MOVEMENT_NOT_OWNER)
  }
  if (movement.arrive_at === null || movement.arrive_at <= at) {
    throw new Error(TroopError.MOVEMENT_NOT_FOUND)
  }
  const reason = await controlBlockerOf(movement, player_id)
  if (reason) {
    throw controlRefused(reason)
  }
  return movement
}

/**
 * The defender's « Entrants » entry of an attack (or the target owner's entry of an interception) disappears: the
 * defender is told when they could see it (effective Détection ≥ 1, not concealed, not misted).
 */
async function withdrawIncoming(movement: MovementEntity, at: number): Promise<void> {
  if (movement.concealed) {
    return
  }
  let defender_player_id: string | null = null
  if (movement.action === MovementAction.ATTACK) {
    try {
      const attacker = await Factory.getRepository().player.get(movement.player_id)
      const target = await resolveAttackTarget({
        attacker_player_id: movement.player_id,
        attacker_faction_code: attacker.faction_code,
        destination: movement.destination,
      })
      defender_player_id = target.defender_player_id
    } catch {
      return
    }
  } else if (movement.action === MovementAction.INTERCEPT && movement.target_movement_id) {
    try {
      defender_player_id = (await Factory.getRepository().movement.getById(movement.target_movement_id)).player_id
    } catch {
      return
    }
  }
  if (!defender_player_id || Factory.getWorldEventService().isMisted(movement.destination, at)) {
    return
  }
  const levels = await AppService.getTechnologyLevels({
    player_id: defender_player_id,
    codes: [ TechnologyCode.DETECTION ],
  })
  if (levels[TechnologyCode.DETECTION] < DETECTION_LEVEL_ALERT) {
    return
  }
  const recipient = defender_player_id
  Factory.afterCommit(() => {
    Factory.getEventBus().emit(AppEvent.MovementIncomingWithdrawn, {
      player_id: recipient,
      movement_id: movement.id,
    })
  })
}

/** 064 §4 on a halted explore: the path crossed so far and the scout disc around the halt cell, no trouvaille. */
async function revealHaltedExplore({
  movement,
  crossed,
  cell,
  scout,
  at,
}: {
  movement: MovementEntity
  crossed: Coordinates[]
  cell: Coordinates
  scout: boolean
  at: number
}): Promise<void> {
  const espionage_level = scout
    ? (await AppService.getTechnologyLevels({
      player_id: movement.player_id,
      codes: [ TechnologyCode.ESPIONAGE ],
    }))[TechnologyCode.ESPIONAGE]
    : 0
  const radius = scoutRevealRadius({
    has_scout: scout,
    espionage_level,
  })
  await Factory.getFogPort().reveal({
    player_id: movement.player_id,
    cells: [
      ...crossed,
      ...discCells(cell, radius),
    ],
    at,
    source: 'explore',
    wreckage: WreckageSource.EXPLORATION,
  })
}

export interface HaltResult {
  post_id: string | null
  joined: 'post' | 'garrison' | 'host'
  coordinates: Coordinates
}

/**
 * « Halte » (§3): the troops stop on the last cell entered (the anchor cell while regrouping or delayed) and are
 * placed by §3.2, walking back along the cells already crossed on this leg when the cell is not free. The movement row
 * goes, its cargo and order stay with the post, its slot becomes the post's.
 */
export async function haltTroopMovement({
  player_id,
  movement_id,
}: {
  player_id: string
  movement_id: string
}): Promise<HaltResult> {
  return runCommand('troop:movement:halt', async () => {
    const repository = Factory.getRepository()
    const at = now()
    const movement = await getControllable({
      player_id,
      movement_id,
      at,
    })
    const timeline = await loadMovementTimeline(movement)
    const position = timeline.positionAt(at)
    const troops = await repository.troop.listByMovement({ movement_id })
    const crossed = timeline.cells.slice(0, position.index + 1)
    const resume: FieldPostResume | null = movement.action === MovementAction.INTERCEPT
      ? null
      : {
        action: movement.action,
        destination: movement.destination,
        combat_strategy: movement.combat_strategy,
        site_id: movement.site_id,
        site_stance: movement.site_stance,
        origin: movement.origin,
      }
    const scout_party = movement.action === MovementAction.EXPLORE
      && FieldPostService.isScoutOnly(troops)
      && !FieldPostService.hasCargo(movement.resources)

    const placement = await placeOnField({
      player_id,
      troops,
      cargo: movement.resources,
      resume,
      kind: scout_party ? 'reconnaissance' : 'halt',
      cells: [ ...crossed ].reverse(),
      host: movement.origin,
      event: 'halted',
      at,
    })
    let result: HaltResult
    if (placement) {
      await repository.movement.delete(movement.id)
      result = {
        post_id: placement.post?.id ?? null,
        joined: placement.joined,
        coordinates: placement.coordinates,
      }
    } else {
      // No cell of the leg fits (a leg from a foreign cell, every cell taken since): the troops head home.
      const home = await nearestHome({
        player_id,
        from: position.cell,
      }) ?? movement.origin
      await repository.movement.delete(movement.id)
      await createTripHome({
        player_id,
        from: position.cell,
        home,
        troops,
        start_at: at,
        resources: movement.resources,
        schedule: 'always',
      })
      result = {
        post_id: null,
        joined: 'garrison',
        coordinates: position.cell,
      }
    }

    await Factory.getJobQueue().cancelTroopMovementFinish({ movement_id })
    if (movement.action === MovementAction.EXPLORE) {
      await revealHaltedExplore({
        movement,
        crossed,
        cell: position.cell,
        scout: FieldPostService.hasScout(troops),
        at,
      })
    }
    if (movement.action === MovementAction.ATTACK || movement.action === MovementAction.INTERCEPT) {
      await withdrawIncoming(movement, at)
    }
    await dropInterceptionsAimedAt({
      target: movement,
      at,
    })
    if (movement.route_id) {
      await Factory.getResourceRoutePort().onTripDiverted({
        movement,
        carriers: troops.map(troop => ({
          code: troop.code,
          count: troop.count,
        })),
        at,
      })
    }
    Factory.afterCommit(() => {
      Factory.getEventBus().emit(AppEvent.TroopMovementUpdated, {
        player_id,
        movement_id,
        event: 'removed',
      })
    })
    return result
  })
}

export interface RedirectTroopMovementParams {
  player_id: string
  movement_id: string
  destination?: Coordinates
  action?: MovementAction
  combat_strategy?: CombatStrategy
  site_stance?: Stance
  target_movement_id?: string
}

export interface RedirectResult {
  movement_id: string
  arrive_at: number
  path: Coordinates[]
  meeting?: { coordinates: Coordinates, meet_at: number }
}

const sameCell = (left: Coordinates, right: Coordinates): boolean => left.x === right.x && left.y === right.y

/**
 * « Modifier » (§5): a new destination and/or order for a movement under way. The row and its id stay; a new leg
 * starts from the last cell entered after the regrouping time (§2.2), at the speed of a new departure from that cell.
 * Every rule of a creation applies (`validateMovementOrder`), except the cap: the movement keeps its slot.
 */
export async function redirectTroopMovement({
  player_id,
  movement_id,
  destination: requested_destination,
  action: requested_action,
  combat_strategy,
  site_stance,
  target_movement_id,
}: RedirectTroopMovementParams): Promise<RedirectResult> {
  return runCommand('troop:movement:redirect', async () => {
    const repository = Factory.getRepository()
    const job_queue = Factory.getJobQueue()
    const at = now()
    const movement = await getControllable({
      player_id,
      movement_id,
      at,
    })
    const timeline = await loadMovementTimeline(movement)
    const current = timeline.positionAt(at).cell
    const action = requested_action ?? movement.action
    const troops = await repository.troop.listByMovement({ movement_id })
    const move_troops = troops.filter(troop => troop.count > 0).map(troop => ({
      code: troop.code,
      count: troop.count,
    }))
    const troop_codes = move_troops.map(troop => troop.code)
    const leg_started_at = at + scaleGameDurationMs(REDIRECT_REGROUP_MS)
    const strategy = combat_strategy ?? (action === movement.action ? movement.combat_strategy ?? undefined : undefined)

    // Slice 064: the new path (and the meeting search) use what the player knows, read once.
    const known = await loadPathKnowledge(player_id)
    let interception: PlannedInterception | null = null
    let destination = requested_destination ?? movement.destination
    if (action === MovementAction.INTERCEPT) {
      TroopService.assertAttackArmy({ move_troops })
      if (!strategy) {
        throw new Error(CombatError.STRATEGY_REQUIRED)
      }
      const target = await resolveInterceptTarget({
        player_id,
        target_movement_id: target_movement_id ?? movement.target_movement_id,
        at,
      })
      // The regrouping comes first: the search starts when the troops set off again.
      interception = await planInterception({
        player_id,
        origin: current,
        troop_codes,
        target,
        at: leg_started_at,
        known,
      })
      if (!interception) {
        throw new Error(InterceptError.TOO_SLOW)
      }
      destination = interception.meeting.cell
    } else if (sameCell(destination, current)) {
      throw new Error(TroopError.MOVEMENT_REDIRECT_SAME_CELL)
    }

    const {
      attack_target,
      expedition_site,
    } = await validateMovementOrder({
      player_id,
      action,
      origin: current,
      destination,
      move_troops,
      resources: movement.resources,
      combat_strategy: strategy,
      site_stance,
      context: 'redirect',
    })

    const route = await planMovementRoute({
      origin: current,
      destination,
      player_id,
      known,
    })
    const going_home = action === MovementAction.BASE && await isOwnSettlement({
      player_id,
      coordinates: destination,
    })
    const speed = await departureSpeed({
      player_id,
      origin: current,
      destination,
      troop_codes,
      is_return: going_home,
    })
    const arrive_at = leg_started_at + durationOf({
      speed,
      troop_codes,
      distance: route.distance,
      origin: current,
      destination,
      at,
    })
    if (interception && arrive_at >= interception.meeting.meet_at) {
      throw new Error(InterceptError.TOO_SLOW)
    }

    const updated = MovementEntity.create({
      ...movement,
      action,
      destination,
      combat_strategy: action === MovementAction.ATTACK || action === MovementAction.INTERCEPT || action === MovementAction.AMBUSH
        ? strategy ?? null
        : null,
      site_id: expedition_site?.id ?? null,
      site_stance: expedition_site ? site_stance ?? movement.site_stance ?? 'careful' : null,
      site_event_id: null,
      target_movement_id: interception?.target.id ?? null,
      path: route.path,
      leg_started_at,
      leg_start_cost: 0,
      arrive_at,
      // §3.1: any order but « Rentrer » (a `base` home) clears `is_return`; sending an outgoing movement home makes it a return.
      is_return: going_home && (movement.is_return || movement.action !== MovementAction.BASE),
      // A concealed attack stays concealed while it stays an attack (050).
      concealed: movement.concealed && movement.action === MovementAction.ATTACK && action === MovementAction.ATTACK,
      // The movement leaves its route (061).
      route_id: null,
    })
    await repository.movement.updateOne(updated)

    await job_queue.cancelTroopMovementFinish({ movement_id })
    await job_queue.scheduleTroopMovementFinish({
      player_id,
      movement_id,
      execute_at: arrive_at,
    })
    if (action === MovementAction.ATTACK || action === MovementAction.SPY) {
      await Factory.getTerritoryPort().onHostileMovementCreated({
        movement: updated,
        at,
      })
    }
    await Factory.getFieldPort().onMovementPlanned({
      movement: updated,
      at,
    })

    // The former defender (or interception target) loses the entry when the movement no longer aims at them.
    const same_attack = movement.action === MovementAction.ATTACK && action === MovementAction.ATTACK
      && sameCell(movement.destination, destination)
    const same_interception = movement.action === MovementAction.INTERCEPT && action === MovementAction.INTERCEPT
      && movement.target_movement_id === updated.target_movement_id
    if ((movement.action === MovementAction.ATTACK && !same_attack) || (movement.action === MovementAction.INTERCEPT && !same_interception)) {
      await withdrawIncoming(movement, at)
    }
    if (attack_target && !updated.concealed) {
      await notifyIncomingAttack({
        defender_player_id: attack_target.defender_player_id,
        target_city_id: attack_target.target_kind === BattleTargetKind.CITY ? attack_target.target_id : null,
        movement_id,
        arrive_at,
        coordinates: destination,
      })
      if (!same_attack) {
        await Factory.getFogPort().onIncomingAttack({
          defender_player_id: attack_target.defender_player_id,
          origin: movement.origin,
          concealed: updated.concealed,
          target_city_id: attack_target.target_kind === BattleTargetKind.CITY ? attack_target.target_id : null,
          at,
        })
      }
    }
    if (interception) {
      await job_queue.scheduleFieldEncounter({
        movement_id: interception.target.id,
        x: interception.meeting.cell.x,
        y: interception.meeting.cell.y,
        execute_at: interception.meeting.meet_at,
      })
      await notifyIncomingAttack({
        defender_player_id: interception.target.player_id,
        target_city_id: null,
        movement_id,
        arrive_at: interception.meeting.meet_at,
        coordinates: interception.meeting.cell,
      })
    }

    // §5.3 step 5: interceptions aimed at this movement whose cell is off the new path fail at once.
    const cells = decodePath(route.path)
    await dropInterceptionsAimedAt({
      target: updated,
      timeline: MovementTimeline.of({
        cells,
        cumulative: await Factory.getRoutePort().cumulativeCosts(cells),
        movement: updated,
      }),
      at,
    })
    if (movement.route_id) {
      await Factory.getResourceRoutePort().onTripDiverted({
        movement,
        carriers: move_troops,
        at,
      })
    }
    Factory.afterCommit(() => {
      Factory.getEventBus().emit(AppEvent.TroopMovementUpdated, {
        player_id,
        movement_id,
        event: 'redirected',
      })
    })
    return {
      movement_id,
      arrive_at,
      path: cells,
      ...(interception
        ? {
          meeting: {
            coordinates: interception.meeting.cell,
            meet_at: interception.meeting.meet_at,
          },
        }
        : {}),
    }
  })
}
