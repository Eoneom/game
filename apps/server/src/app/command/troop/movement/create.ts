import { Factory } from '#adapter/factory'
import { AppService } from '#app/service'
import { runCommand } from '#command/run'
import { AppEvent } from '#core/events'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostEntity } from '#core/outpost/entity'
import { OutpostError } from '#core/outpost/error'
import { CombatError } from '#core/combat/error'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { MovementAction } from '#core/troop/constant/movement-action'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { RelicModifiers } from '#core/relic/modifiers'
import {
  resolveAttackTarget,
  ResolvedAttackTarget,
} from '#app/command/troop/movement/attack-target'
import { resolveSpyTarget } from '#app/command/troop/movement/spy-target'
import { resolveReinforceTarget } from '#app/command/troop/movement/reinforce-target'
import {
  assertSupportArmy,
  resolveSupportTarget,
} from '#app/command/troop/movement/support-target'
import { GuildError } from '#core/guild/error'
import { TroopCode } from '#core/troop/constant/code'
import {
  DETECTION_LEVEL_ALERT,
  IntelService,
} from '#core/intel/service'
import { TechnologyCode } from '#core/technology/constant/code'
import { ExchangeService } from '#core/exchange/service'
import { TroopEntity } from '#core/troop/entity'
import { TroopError } from '#core/troop/error'
import { MovementEntity } from '#core/troop/movement/entity'
import { TroopService } from '#core/troop/service'
import { WreckageError } from '#core/wreckage/error'
import type { Stance } from '#core/expedition/constant/stance'
import { SiteError } from '#core/site/error'
import { SiteService } from '#core/site/service'
import type { Site } from '#core/site/type'
import { TroopCount } from '#core/troop/type'
import { planMovementRoute } from '#app/command/troop/movement/route'
import { Coordinates } from '#core/world/value/coordinates'
import { Resource } from '#shared/resource'
import { exchange_lot_size } from '#core/exchange/constant/lot'
import { WorldEventError } from '#core/world-event/error'
import { now } from '#shared/time'
import { WorldError } from '#core/world/error'
import { FieldPostError } from '#core/troop/post/error'

export interface CreateTroopMovementParams {
  player_id: string
  origin: Coordinates
  destination: Coordinates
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
  /** « Avancer vers… » from a field post (slice 064): the only way to leave a reconnaissance's cell. */
  from_post?: boolean
  /** Fixed duration of a movement onto its own cell (an expedition on a post's site, slice 064). */
  local_duration_ms?: number
}

export interface CreateTroopMovementResult {
  movement_id: string
  deleted_outpost_id?: string
}

const EMPTY_RESOURCES: Resource = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

export async function createTroopMovement({
  player_id,
  action,
  origin,
  destination,
  move_troops,
  resources = EMPTY_RESOURCES,
  combat_strategy,
  site_stance,
  route_id,
  terraform_work_id,
  from_post = false,
  local_duration_ms,
}: CreateTroopMovementParams): Promise<CreateTroopMovementResult> {
  return runCommand('troop:move', async () => {
    const repository = Factory.getRepository()
    const job_queue = Factory.getJobQueue()
    const fog = Factory.getFogPort()

    // Exchange convoys are created by the system on each fill only (slice 035).
    if (action === MovementAction.EXCHANGE) {
      throw new Error(TroopError.MOVEMENT_ACTION_NOT_IMPLEMENTED)
    }
    // Terraform convoys come from an outpost improvement order only (slice 060).
    if (action === MovementAction.TERRAFORM && !terraform_work_id) {
      throw new Error(TroopError.MOVEMENT_ACTION_NOT_IMPLEMENTED)
    }

    // Slice 064: only an explore or a caravan sale reaches an Inconnu cell (system players know every cell).
    const destination_known = await fog.knows({
      player_id,
      coordinates: destination,
    })
    if (!destination_known && action !== MovementAction.EXPLORE && action !== MovementAction.CARAVAN) {
      throw new Error(WorldError.CELL_UNKNOWN)
    }
    // Troops in reconnaissance only advance or return (slice 064 §5).
    if (!from_post && await fog.postAt({
      player_id,
      coordinates: origin,
    })) {
      throw new Error(FieldPostError.USE_ACTIONS)
    }

    let attack_target: ResolvedAttackTarget | null = null

    if (action === MovementAction.ATTACK) {
      if (!combat_strategy) {
        throw new Error(CombatError.STRATEGY_REQUIRED)
      }
      TroopService.assertAttackArmy({ move_troops })
      const attacker = await repository.player.get(player_id)
      attack_target = await resolveAttackTarget({
        attacker_player_id: player_id,
        attacker_faction_code: attacker.faction_code,
        destination,
      })
    }

    if (action === MovementAction.SPY) {
      const levels = await AppService.getTechnologyLevels({
        player_id,
        codes: [ TechnologyCode.ESPIONAGE ]
      })
      IntelService.assertEspionageLevel({ espionage_level: levels[TechnologyCode.ESPIONAGE] })
      IntelService.assertScoutsOnly({ move_troops })
      const spy = await repository.player.get(player_id)
      await resolveSpyTarget({
        spy_player_id: player_id,
        spy_faction_code: spy.faction_code,
        destination,
      })
    }

    if (action === MovementAction.REINFORCE) {
      await resolveReinforceTarget({
        player_id,
        destination,
      })
      TroopService.assertReinforcementArmy({ move_troops })
    }

    if (action === MovementAction.SUPPORT) {
      // « Soutenir » (slice 056): an own or same-faction city, no combat unit.
      await resolveSupportTarget({
        player_id,
        destination,
      })
      assertSupportArmy({ move_troops })
    }

    // Slice 056: the « Caravane blindée » only hauls (transports, board deliveries, moves home) and never attacks.
    if (move_troops.some(troop => troop.count > 0 && troop.code === TroopCode.MERCHANTS_CARAVAN)
      && action !== MovementAction.TRANSPORT && action !== MovementAction.BASE) {
      throw new Error(GuildError.TROOP_RESTRICTED)
    }

    if (action === MovementAction.COLLECT) {
      // « Récupérer » (slice 048): a Cartographié cell (slice 064), carriers and salvagers only.
      await assertCollectDestination({
        player_id,
        destination,
      })
      TroopService.assertCollectArmy({ move_troops })
    }

    if (action === MovementAction.CARAVAN) {
      // « Vendre à la caravane » (slice 053): carriers only, whole lots of the demanded resource, to an active caravan.
      await assertCaravanDestination({
        destination,
        resources,
        at: now(),
      })
      TroopService.assertCaravanArmy({ move_troops })
    }

    // Slice 049: an explore to a cell with a visible site is an expedition; public sites refuse temporary outposts.
    const expedition_site = action === MovementAction.EXPLORE
      ? await resolveExpeditionSite({
        player_id,
        destination,
        destination_known,
        with_diggers: move_troops.some(troop => troop.count > 0 && troop.code === TroopCode.DIGGERS_DIGGER),
      })
      : null
    if (action === MovementAction.BASE) {
      await assertNoPublicSite({
        player_id,
        destination,
      })
      // Sea, lake and peaks hold no camp (slice 055 §5).
      const destination_cell = await repository.cell.getCell({ coordinates: destination })
      if (!destination_cell.allowsOutpost()) {
        throw new Error(OutpostError.TERRAIN_NOT_ALLOWED)
      }
      // No camp on another player's territory (slice 065); stationing in an own city or outpost is always allowed.
      await Factory.getTerritoryPort().assertMaySettle({
        player_id,
        cell: { coordinates: destination },
        allow_own_settlement: true,
      })
    }

    // Faction logistics bonus (slice 039): carrier capacity now, non-combat speed at creation below.
    const logistics = await AppService.getLogisticsModifier({ player_id })

    // A guild pickup (« Transport », « Rapatriement ») sends empty carriers to load the requester's goods (slice 056).
    const empty_pickup = action === MovementAction.TRANSPORT && TroopService.getTransportLoad({ resources }) === 0
      && await Factory.getGuildPort().allowsEmptyTransport({
        player_id,
        destination,
      })
    if (!empty_pickup) {
      TroopService.assertTransportResources({
        action,
        resources,
        move_troops,
        carrier_capacity_multiplier: logistics.transport_capacity,
      })
    }

    await AppService.assertMovementCapacity({ player_id })

    const origin_cell = await repository.cell.getCell({ coordinates: origin })

    const [
      origin_city,
      outpost
    ] = await Promise.all([
      repository.city.searchByCell({ cell_id: origin_cell.id }),
      repository.outpost.searchByCell({ cell_id: origin_cell.id }),
    ])
    // Stationed reinforcements only leave through their owner's recall (slice 033).
    const is_foreign_city = Boolean(origin_city && !origin_city.isOwnedBy(player_id))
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
    if (action === MovementAction.TRANSPORT || action === MovementAction.CARAVAN || action === MovementAction.TERRAFORM) {
      const stock = await repository.resource_stock.getByCellId({ cell_id: origin_cell.id })
      updated_stock = stock.purchase({ resource: resources })
    }

    // The fastest path over the terrain (slice 055 §4): its cost is the distance, its cells are stored.
    const route = await planMovementRoute({
      origin,
      destination,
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
      start_at: now(),
      resources,
      combat_strategy: action === MovementAction.ATTACK ? combat_strategy ?? null : null,
      propulsion_level,
      non_combat_speed_multiplier: logistics.non_combat_speed,
      relic_speed_multiplier: relic_speed_multiplier * guild_speed_multiplier,
      // The owner recall of a reinforcement is a trip home (« Retours », slice 045).
      is_return: is_foreign_city,
      // Storm and mist regions slow movements leaving or entering them (slice 053), fixed at creation.
      duration_multiplier: Factory.getWorldEventService().getMovementDurationMultiplier(origin, destination, now()),
      // A pickup on the origin's own cell takes a fixed time (slice 048).
      duration_ms: action === MovementAction.COLLECT && distance === 0
        ? TroopService.getLocalCollectDuration()
        : distance === 0 ? local_duration_ms : undefined,
      path: route.path,
      route_id: route_id ?? null,
    })
    const movement = expedition_site || concealed
      ? MovementEntity.create({
        ...created_movement,
        ...(expedition_site
          ? {
            site_id: expedition_site.id,
            site_stance: site_stance ?? 'careful',
          }
          : {}),
        concealed,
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

    await job_queue.scheduleTroopMovementFinish({
      player_id,
      movement_id: movement.id,
      execute_at: arrive_at,
    })

    // Slice 065: an attack or a spy crossing someone's territory is announced when it enters it.
    if (action === MovementAction.ATTACK || action === MovementAction.SPY) {
      await Factory.getTerritoryPort().onHostileMovementCreated({
        movement,
        at: now(),
      })
    }

    if (deleted_outpost_id) {
      // The camp left empty disappears: its vision ends (slice 064).
      await fog.onSettlementChanged({
        coordinates: origin,
        at: now(),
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
        at: now(),
      })
    }

    return {
      movement_id: movement.id,
      deleted_outpost_id,
    }
  })
}

/**
 * The site an `explore` targets (slice 049): the viewer's private site, then a surfacing one, then a public one;
 * `site:already-visited` when the player already used their visit of that public site. System players never run
 * expeditions.
 */
async function resolveExpeditionSite({
  player_id,
  destination,
  destination_known,
  with_diggers,
}: {
  player_id: string
  destination: Coordinates
  /** A public site counts as visible only on a Cartographié cell (slice 064): otherwise it is found on arrival. */
  destination_known: boolean
  /** « Fouilleur » units (slice 056): one more visit of a public site before it is spent for the sender. */
  with_diggers: boolean
}): Promise<Site | null> {
  const repository = Factory.getRepository()
  const player = await repository.player.get(player_id)
  if (player.system_controlled) {
    return null
  }
  const destination_cell = await repository.cell.getCell({ coordinates: destination })
  const sites = await repository.site.listOnCell({ cell_id: destination_cell.id })
  const site = SiteService.pickVisibleOnCell(sites.filter(candidate => destination_known || candidate.kind !== 'public'), player_id, now())
  if (site?.kind === 'public' && await repository.site.hasVisited({
    site_id: site.id,
    player_id,
  })) {
    const second_visit = with_diggers && await repository.guild.countExpeditions({
      site_id: site.id,
      player_id,
    }) < 2
    if (!second_visit) {
      throw new Error(SiteError.ALREADY_VISITED)
    }
  }
  return site
}

/** A temporary outpost cannot be set up on a public site (slice 049), unless the player already holds the cell. */
async function assertNoPublicSite({
  player_id,
  destination,
}: {
  player_id: string
  destination: Coordinates
}): Promise<void> {
  const repository = Factory.getRepository()
  const destination_cell = await repository.cell.getCell({ coordinates: destination })
  const sites = await repository.site.listOnCell({ cell_id: destination_cell.id })
  if (!sites.some(site => site.kind === 'public' && SiteService.isActive(site, now()))) {
    return
  }
  const [
    city,
    outpost,
  ] = await Promise.all([
    repository.city.searchByCell({ cell_id: destination_cell.id }),
    repository.outpost.searchByCell({ cell_id: destination_cell.id }),
  ])
  if (!city?.isOwnedBy(player_id) && !outpost?.isOwnedBy(player_id)) {
    throw new Error(SiteError.CELL_HAS_SITE)
  }
}

/**
 * A caravan sale (slice 053) goes to an active « Caravane marchande » with whole lots of its resource only.
 * The movement does not carry the event id: the sale finds the caravan by destination at arrival.
 */
async function assertCaravanDestination({
  destination,
  resources,
  at,
}: {
  destination: Coordinates
  resources: Resource
  at: number
}): Promise<void> {
  const caravans = await Factory.getRepository().world_event.listByStatuses([ 'active' ])
  const caravan = caravans.find(event => event.code === 'merchant_caravan'
    && event.point?.x === destination.x
    && event.point?.y === destination.y
    && event.ends_at > at)
  if (!caravan || !caravan.params.resource) {
    throw new Error(WorldEventError.CARAVAN_NOT_HERE)
  }
  const resource = caravan.params.resource
  const lot = exchange_lot_size[resource]
  const others = (Object.keys(resources) as (keyof Resource)[]).filter(key => key !== resource && resources[key] !== 0)
  if (others.length > 0 || resources[resource] <= 0 || resources[resource] % lot !== 0) {
    throw new Error(WorldEventError.CARAVAN_WRONG_RESOURCE)
  }
}

/** `collect` needs the destination cell Cartographié for the player or an ally (slices 048 / 064). */
async function assertCollectDestination({
  player_id,
  destination,
}: {
  player_id: string
  destination: Coordinates
}): Promise<void> {
  if (!await Factory.getFogPort().knows({
    player_id,
    coordinates: destination,
  })) {
    throw new Error(WreckageError.CELL_NOT_EXPLORED)
  }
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
