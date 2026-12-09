import { Factory } from '#app/factory'
import { AppService } from '#app/service'
import { runCommand } from '#command/run'
import type { FieldPostEvent } from '#app/event-bus'
import {
  planInterception,
  type PlannedInterception,
  resolveInterceptTarget,
} from '#app/command/troop/movement/intercept'
import {
  loadPathKnowledge,
  planMovementRoute,
} from '#app/command/troop/movement/route'
import { validateMovementOrder } from '#app/command/troop/movement/validate'
import {
  closePost,
  emitPostUpdated,
} from '#app/command/troop/post/shared'
import { CityError } from '#core/city/error'
import { AppEvent } from '#core/events'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostEntity } from '#core/outpost/entity'
import { CombatError } from '#core/combat/error'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { MovementAction } from '#core/troop/constant/movement-action'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { RelicModifiers } from '#core/relic/modifiers'
import { DETECTION_LEVEL_ALERT } from '#core/intel/service'
import { TechnologyCode } from '#core/technology/constant/code'
import { ExchangeService } from '#core/exchange/service'
import { TroopEntity } from '#core/troop/entity'
import { TroopError } from '#core/troop/error'
import { InterceptError } from '#core/troop/interception/error'
import { MovementEntity } from '#core/troop/movement/entity'
import type { FieldPost } from '#core/troop/post/entity'
import { FieldPostError } from '#core/troop/post/error'
import { FieldPostService } from '#core/troop/post/service'
import { TroopService } from '#core/troop/service'
import type { Stance } from '#core/expedition/constant/stance'
import { TroopCount } from '#core/troop/type'
import { Coordinates } from '#core/world/value/coordinates'
import type { AttackMode } from '#core/occupation/constant'
import { OccupationError } from '#core/occupation/error'
import { combatRoleFor } from '#core/combat/troop-combat'
import { CombatRole } from '#core/troop/constant/combat-role'
import { Resource } from '#shared/resource'
import { now } from '#shared/time'

interface CreateTroopMovementParams {
  player_id: string
  origin: Coordinates
  /** Not sent for an `intercept`: the server computes the meeting cell (slice 068 §6.1). */
  destination?: Coordinates
  action: MovementAction
  move_troops: TroopCount[]
  resources?: Resource
  combat_strategy?: CombatStrategy
  /** Expedition default if the site event times out (slice 049); ignored without a site. */
  site_stance?: Stance
  /** A trip of this resource route (slice 061): its assigned carriers may leave, the movement carries the route id. */
  route_id?: string
  /** The outpost improvement order sending this `terraform` convoy (slice 060); the only way to create one. */
  terraform_work_id?: string
  /** The target of an `intercept` (slice 068). */
  target_movement_id?: string
  /** What the post the troops leave tells its owner (slice 068: « Reprendre », « Avancer vers… », any order). */
  post_event?: FieldPostEvent
  /** Fixed duration of a movement onto its own cell (an expedition on a post's site, slice 064). */
  local_duration_ms?: number
  /** Slice 070: « Piller » or « Occuper » for an attack on a city or a permanent outpost (default « Piller »). */
  attack_mode?: AttackMode | null
}

interface CreateTroopMovementResult {
  movement_id: string
  deleted_outpost_id?: string
  /** The meeting cell of an `intercept` (slice 068 §6.1). */
  meeting?: { coordinates: Coordinates, meet_at: number }
}

const EMPTY_RESOURCES: Resource = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

const subtract = (left: Resource, right: Resource): Resource => ({
  plastic: left.plastic - right.plastic,
  mushroom: left.mushroom - right.mushroom,
  plasma: left.plasma - right.plasma,
  water: left.water - right.water,
})

export async function createTroopMovement({
  player_id,
  action,
  origin,
  destination: requested_destination,
  move_troops,
  resources = EMPTY_RESOURCES,
  combat_strategy,
  site_stance,
  route_id,
  terraform_work_id,
  target_movement_id,
  post_event = 'advanced',
  local_duration_ms,
  attack_mode: requested_attack_mode = null,
}: CreateTroopMovementParams): Promise<CreateTroopMovementResult> {
  return runCommand('troop:move', async () => {
    const repository = Factory.getRepository()
    const job_queue = Factory.getJobQueue()
    const fog = Factory.getFogPort()
    const at = now()
    // Slice 064: the path (and the meeting search) use what the player knows, read once.
    const known = await loadPathKnowledge(player_id)

    // Slice 068 §6: an interception's destination is the meeting cell, computed here and never taken from the client.
    let interception: PlannedInterception | null = null
    let destination = requested_destination
    if (action === MovementAction.INTERCEPT) {
      TroopService.assertAttackArmy({ move_troops })
      if (!combat_strategy) {
        throw new Error(CombatError.STRATEGY_REQUIRED)
      }
      const target = await resolveInterceptTarget({
        player_id,
        target_movement_id,
        at,
      })
      interception = await planInterception({
        player_id,
        origin,
        troop_codes: move_troops.filter(troop => troop.count > 0).map(troop => troop.code),
        target,
        at,
        known,
      })
      if (!interception) {
        throw new Error(InterceptError.TOO_SLOW)
      }
      destination = interception.meeting.cell
    }
    if (!destination) {
      throw new Error(TroopError.MOVEMENT_ACTION_NOT_IMPLEMENTED)
    }

    // Slice 068 §4.3: troops leaving a field post take its cargo (the whole stack) or the goods they name (a subset).
    const origin_post = await fog.postAt({
      player_id,
      coordinates: origin,
    })
    let carried = resources
    let post_whole = false
    let post_stack: TroopEntity[] = []
    if (origin_post) {
      post_stack = (await repository.troop.listInCell({
        cell_id: origin_post.cell_id,
        player_id,
      })).filter(troop => troop.movement_id === null && troop.count > 0)
      post_whole = post_stack.every(troop => (move_troops.find(entry => entry.code === troop.code)?.count ?? 0) >= troop.count)
      if (post_whole) {
        carried = origin_post.cargo
      } else if (FieldPostService.hasCargo(resources)) {
        const left = subtract(origin_post.cargo, resources)
        if (left.plastic < 0 || left.mushroom < 0 || left.plasma < 0 || left.water < 0) {
          throw new Error(CityError.NOT_ENOUGH_RESOURCES)
        }
      }
    }

    const {
      attack_target,
      attack_mode,
      expedition_site,
      logistics,
    } = await validateMovementOrder({
      player_id,
      action,
      origin,
      destination,
      move_troops,
      resources: carried,
      combat_strategy,
      site_stance,
      terraform_work_id,
      attack_mode: requested_attack_mode,
      context: origin_post ? 'post' : 'create',
    })

    if (origin_post && !post_whole) {
      const staying = post_stack.map(troop => ({
        code: troop.code,
        count: troop.count - (move_troops.find(entry => entry.code === troop.code)?.count ?? 0),
      }))
      if (!FieldPostService.canCarry({
        troops: staying,
        cargo: subtract(origin_post.cargo, carried),
        carrier_capacity_multiplier: logistics.transport_capacity,
      })) {
        throw new Error(FieldPostError.CARGO_STRANDED)
      }
    }

    // The whole stack of a post replaces the post's slot (slice 068 §4.3).
    await AppService.assertMovementCapacity({
      player_id,
      replaced_movement_count: post_whole ? 1 : 0,
    })

    const origin_cell = await repository.cell.getCell({ coordinates: origin })

    const [
      origin_city,
      outpost
    ] = await Promise.all([
      repository.city.searchByCell({ cell_id: origin_cell.id }),
      repository.outpost.searchByCell({ cell_id: origin_cell.id }),
    ])
    // Slice 070: the occupier leaves an occupied place with any order (as from a post); the owner's combat units are
    // confined there; an ally of the occupier leaves as a recall.
    const departure = await Factory.getOccupationPort().departureRole({
      player_id,
      cell_id: origin_cell.id,
    })
    if (departure === 'owner' && move_troops.some(troop => troop.count > 0 && combatRoleFor(troop.code) === CombatRole.COMBAT)) {
      throw new Error(OccupationError.UNITS_CONFINED)
    }
    // Stationed reinforcements only leave through their owner's recall (slice 033).
    const is_foreign_city = Boolean(origin_city && !origin_city.isOwnedBy(player_id)) && departure !== 'occupier'
    if (is_foreign_city) {
      await assertRecallDestination({
        player_id,
        action,
        destination,
      })
    }

    const [
      origin_troops,
      exchange_reservations,
      route_reservations,
    ] = await Promise.all([
      repository.troop.listInCell({
        cell_id: origin_cell.id,
        player_id,
      }),
      repository.exchange.listReservedInCell({
        cell_id: origin_cell.id,
        player_id,
      }),
      // Carriers assigned to resource routes (slice 061), except the route this trip belongs to.
      Factory.getResourceRoutePort().reservedCarriers({
        cell_id: origin_cell.id,
        player_id,
        except_route_id: route_id ?? null,
      }),
    ])

    // Carriers reserved by open exchange orders or routes stay on the cell but cannot leave (slice 035, 061).
    const have_enough_troops = TroopService.haveEnoughTroops({
      origin_troops: ExchangeService.availableTroops({
        troops: origin_troops,
        reservations: [
          ...exchange_reservations,
          ...route_reservations,
        ],
      }),
      move_troops,
    })
    if (!have_enough_troops) {
      throw new Error(TroopError.NOT_ENOUGH_TROOPS)
    }

    let updated_stock = null
    if (!origin_post && (action === MovementAction.TRANSPORT || action === MovementAction.CARAVAN || action === MovementAction.TERRAFORM)) {
      const stock = await repository.resource_stock.getByCellId({ cell_id: origin_cell.id })
      updated_stock = stock.purchase({ resource: carried })
    }

    // The fastest path over the terrain (slice 055 §4): its cost is the distance, its cells are stored.
    const route = await planMovementRoute({
      origin,
      destination,
      player_id,
      known,
    })
    const distance = route.distance

    const {
      updated_origin_troops,
      split_troops,
    } = TroopService.splitTroops({
      origin_troops: origin_troops,
      troops_to_split: move_troops,
    })

    const propulsion_level = await AppService.getTacticalPropulsionLevel({ player_id })
    // Relic speed (slice 050), snapshotted at creation like Propulsion; « Nuit sans étoiles » conceals attacks.
    const relic_speed_multiplier = await AppService.getRelicSpeedMultiplier({
      player_id,
      origin,
      troop_codes: split_troops.map(troop => troop.code),
    })
    // Guild speed (slice 056): Convoyeurs boost, Relais routier at either end.
    const guild_speed_multiplier = await AppService.getGuildSpeedMultiplier({
      player_id,
      origin,
      destination,
      troop_codes: split_troops.map(troop => troop.code),
      is_return: is_foreign_city,
    })
    const concealed = action === MovementAction.ATTACK && Boolean(origin_city?.isOwnedBy(player_id))
      && RelicModifiers.concealsAttacksFrom(await AppService.getRelicEffects({ player_id }), origin_city?.id ?? null)

    const {
      movement: created_movement, arrive_at
    } = TroopService.createMovement({
      player_id,
      origin,
      destination,
      action,
      distance,
      troops: split_troops,
      start_at: at,
      resources: carried,
      combat_strategy: action === MovementAction.ATTACK || action === MovementAction.INTERCEPT || action === MovementAction.AMBUSH
        ? combat_strategy ?? null
        : null,
      propulsion_level,
      non_combat_speed_multiplier: logistics.non_combat_speed,
      relic_speed_multiplier: relic_speed_multiplier * guild_speed_multiplier,
      // The owner recall of a reinforcement is a trip home (« Retours », slice 045).
      is_return: is_foreign_city,
      // Storm and mist regions slow movements leaving or entering them (slice 053), fixed at creation.
      duration_multiplier: Factory.getWorldEventService().getMovementDurationMultiplier(origin, destination, at),
      // A pickup on the origin's own cell takes a fixed time (slice 048).
      duration_ms: action === MovementAction.COLLECT && distance === 0
        ? TroopService.getLocalCollectDuration()
        : distance === 0 ? local_duration_ms : undefined,
      path: route.path,
      route_id: route_id ?? null,
    })
    // « Strictly before » (§6.2): the planned path must still get the troops there before the target.
    if (interception && arrive_at >= interception.meeting.meet_at) {
      throw new Error(InterceptError.TOO_SLOW)
    }
    const movement = expedition_site || concealed || interception || attack_mode
      ? MovementEntity.create({
        ...created_movement,
        ...(expedition_site
          ? {
            site_id: expedition_site.id,
            site_stance: site_stance ?? 'careful',
          }
          : {}),
        concealed,
        target_movement_id: interception?.target.id ?? null,
        attack_mode,
      })
      : created_movement

    const movement_troops = TroopService.assignToMovement({
      troops: split_troops,
      movement_id: movement.id,
    })

    let save: {
      troops_to_create: TroopEntity[]
      movement_to_create: MovementEntity
    } & ({
      type: 'update'
      troops_to_update: TroopEntity[]
    } | {
      type: 'delete'
      outpost_to_delete: OutpostEntity
      troops_to_delete: TroopEntity[]
    })

    // Only the player's own temporary outpost disappears when they leave it empty.
    if (
      outpost?.type === OutpostType.TEMPORARY
      && outpost.isOwnedBy(player_id)
      && TroopService.areTroopsEmpty({ troops: updated_origin_troops })
    ) {
      save = {
        type: 'delete',
        troops_to_create: movement_troops,
        movement_to_create: movement,
        outpost_to_delete: outpost,
        troops_to_delete: updated_origin_troops,
      }
    } else {
      save = {
        type: 'update',
        troops_to_update: updated_origin_troops,
        troops_to_create: movement_troops,
        movement_to_create: movement,
      }
    }

    await repository.movement.create(save.movement_to_create)

    const promises: Promise<void | string>[] = [ ...save.troops_to_create.map(troop => repository.troop.create(troop)) ]

    if (updated_stock) {
      promises.push(repository.resource_stock.updateOne(updated_stock))
    }

    let deleted_outpost_id: string | undefined = undefined

    switch (save.type) {
    case 'update':
      promises.push(...save.troops_to_update.map(troop => repository.troop.updateOne(troop)))
      break

    case 'delete':
      promises.push(repository.outpost.delete(save.outpost_to_delete.id))
      promises.push(...save.troops_to_delete.map(troop => repository.troop.delete(troop.id)))
      deleted_outpost_id = save.outpost_to_delete.id
    }

    await Promise.all(promises)

    if (origin_post) {
      if (post_whole) {
        // The post goes with its whole stack; its slot became the movement's.
        await repository.field_post.delete(origin_post.id)
        await closePost({
          post: origin_post,
          event: post_event,
          at,
          already_deleted: true,
        })
      } else {
        const left: FieldPost = {
          ...origin_post,
          cargo: subtract(origin_post.cargo, carried),
        }
        await repository.field_post.save(left)
        emitPostUpdated({
          post: left,
          event: post_event,
          vision_changed: false,
          member_ids: [ player_id ],
        })
      }
    }

    await job_queue.scheduleTroopMovementFinish({
      player_id,
      movement_id: movement.id,
      execute_at: arrive_at,
    })

    // Slice 070: a garrison left without combat units ends its occupation (`abandoned`).
    if (departure === 'occupier' || departure === 'garrison_ally') {
      await Factory.getOccupationPort().onTroopsLeft({
        cell_id: origin_cell.id,
        player_id,
        at,
      })
    }

    // Slice 065: an attack or a spy crossing someone's territory is announced when it enters it.
    if (action === MovementAction.ATTACK || action === MovementAction.SPY) {
      await Factory.getTerritoryPort().onHostileMovementCreated({
        movement,
        at,
      })
    }
    // Slice 068 §7.2: ambushes on the path.
    await Factory.getFieldPort().onMovementPlanned({
      movement,
      at,
    })

    if (interception) {
      // §6.3: the encounter at the target's entry, and the target's owner warned under the 030 rules.
      await job_queue.scheduleFieldEncounter({
        movement_id: interception.target.id,
        x: interception.meeting.cell.x,
        y: interception.meeting.cell.y,
        execute_at: interception.meeting.meet_at,
      })
      await notifyIncomingAttack({
        defender_player_id: interception.target.player_id,
        target_city_id: null,
        movement_id: movement.id,
        arrive_at: interception.meeting.meet_at,
        coordinates: interception.meeting.cell,
      })
    }

    if (deleted_outpost_id) {
      // The camp left empty disappears: its vision ends (slice 064).
      await fog.onSettlementChanged({
        coordinates: origin,
        at,
        lost: {
          player_id,
          kind: 'outpost',
        },
      })
      Factory.getEventBus().emit(AppEvent.OutpostDeleted, {
        player_id,
        outpost_id: deleted_outpost_id
      })
    }

    if (origin_city && is_foreign_city) {
      Factory.getEventBus().emit(AppEvent.ReinforcementRecalled, {
        player_id: origin_city.player_id,
        city_id: origin_city.id,
        owner_player_id: player_id,
        movement_id: movement.id,
      })
    }

    if (attack_target && !movement.concealed) {
      await notifyIncomingAttack({
        defender_player_id: attack_target.defender_player_id,
        target_city_id: attack_target.target_kind === BattleTargetKind.CITY ? attack_target.target_id : null,
        movement_id: movement.id,
        arrive_at,
        coordinates: destination,
      })
      // From Détection 2 the defender maps the attacker's origin cell at once (slice 064 §4).
      await fog.onIncomingAttack({
        defender_player_id: attack_target.defender_player_id,
        origin,
        concealed: movement.concealed,
        target_city_id: attack_target.target_kind === BattleTargetKind.CITY ? attack_target.target_id : null,
        at,
      })
    }

    return {
      movement_id: movement.id,
      deleted_outpost_id,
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

/** From another player's city only a `base` recall to one of the player's own cities or outposts is allowed. */
async function assertRecallDestination({
  player_id,
  action,
  destination,
}: {
  player_id: string
  action: MovementAction
  destination: Coordinates
}): Promise<void> {
  if (action !== MovementAction.BASE) {
    throw new Error(TroopError.MOVEMENT_FOREIGN_ORIGIN)
  }
  const repository = Factory.getRepository()
  const destination_cell = await repository.cell.getCell({ coordinates: destination })
  const [
    city,
    outpost
  ] = await Promise.all([
    repository.city.searchByCell({ cell_id: destination_cell.id }),
    repository.outpost.searchByCell({ cell_id: destination_cell.id }),
  ])
  if (!city?.isOwnedBy(player_id) && !outpost?.isOwnedBy(player_id)) {
    throw new Error(TroopError.MOVEMENT_FOREIGN_ORIGIN)
  }
}

/**
 * Warns the defender of a new attack once they have `detection` ≥ 1 (slice 030), relic detection bonus of the
 * targeted city included (slice 050). Concealed attacks never reach here; attacks into the mist stay hidden
 * (slice 053). Also used by horde waves.
 */
export async function notifyIncomingAttack({
  defender_player_id,
  target_city_id,
  movement_id,
  arrive_at,
  coordinates,
}: {
  defender_player_id: string
  target_city_id: string | null
  movement_id: string
  arrive_at: number
  coordinates: Coordinates
}): Promise<void> {
  if (Factory.getWorldEventService().isMisted(coordinates, now())) {
    return
  }
  const levels = await AppService.getTechnologyLevels({
    player_id: defender_player_id,
    codes: [ TechnologyCode.DETECTION ]
  })
  const bonus = target_city_id
    ? RelicModifiers.detectionBonus(await AppService.getRelicEffects({ player_id: defender_player_id }), target_city_id)
    : 0
  if (levels[TechnologyCode.DETECTION] + bonus < DETECTION_LEVEL_ALERT) {
    return
  }

  Factory.getEventBus().emit(AppEvent.MovementIncoming, {
    player_id: defender_player_id,
    movement_id,
    arrive_at,
  })
}
