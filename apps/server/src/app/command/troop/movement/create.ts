import { Factory } from '#adapter/factory'
import { AppService } from '#app/service'
import { runCommand } from '#command/run'
import { AppEvent } from '#core/events'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostEntity } from '#core/outpost/entity'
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
import { WorldService } from '#core/world/service'
import { Coordinates } from '#core/world/value/coordinates'
import { Resource } from '#shared/resource'
import { now } from '#shared/time'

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
}: CreateTroopMovementParams): Promise<CreateTroopMovementResult> {
  return runCommand('troop:move', async () => {
    const repository = Factory.getRepository()
    const job_queue = Factory.getJobQueue()

    // Exchange convoys are created by the system on each fill only (slice 035).
    if (action === MovementAction.EXCHANGE) {
      throw new Error(TroopError.MOVEMENT_ACTION_NOT_IMPLEMENTED)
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

    if (action === MovementAction.COLLECT) {
      // « Récupérer » (slice 048): any explored cell, carriers and salvagers only; no knowledge needed.
      await assertCollectDestination({
        player_id,
        destination,
      })
      TroopService.assertCollectArmy({ move_troops })
    }

    // Slice 049: an explore to a cell with a visible site is an expedition; public sites refuse temporary outposts.
    const expedition_site = action === MovementAction.EXPLORE
      ? await resolveExpeditionSite({
        player_id,
        destination,
      })
      : null
    if (action === MovementAction.BASE) {
      await assertNoPublicSite({
        player_id,
        destination,
      })
    }

    // Faction logistics bonus (slice 039): carrier capacity now, non-combat speed at creation below.
    const logistics = await AppService.getLogisticsModifier({ player_id })

    TroopService.assertTransportResources({
      action,
      resources,
      move_troops,
      carrier_capacity_multiplier: logistics.transport_capacity,
    })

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
      exchange_reservations
    ] = await Promise.all([
      repository.troop.listInCell({
        cell_id: origin_cell.id,
        player_id,
      }),
      repository.exchange.listReservedInCell({
        cell_id: origin_cell.id,
        player_id,
      }),
    ])

    // Carriers reserved by open exchange orders stay on the cell but cannot leave (slice 035).
    const have_enough_troops = TroopService.haveEnoughTroops({
      origin_troops: ExchangeService.availableTroops({
        troops: origin_troops,
        reservations: exchange_reservations,
      }),
      move_troops,
    })
    if (!have_enough_troops) {
      throw new Error(TroopError.NOT_ENOUGH_TROOPS)
    }

    let updated_stock = null
    if (action === MovementAction.TRANSPORT) {
      const stock = await repository.resource_stock.getByCellId({ cell_id: origin_cell.id })
      updated_stock = stock.purchase({ resource: resources })
    }

    const distance = WorldService.getDistance({
      origin,
      destination,
    })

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
      relic_speed_multiplier,
      // The owner recall of a reinforcement is a trip home (« Retours », slice 045).
      is_return: is_foreign_city,
      // A pickup on the origin's own cell takes a fixed time (slice 048).
      duration_ms: action === MovementAction.COLLECT && distance === 0
        ? TroopService.getLocalCollectDuration()
        : undefined,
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

    if (deleted_outpost_id) {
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
}: {
  player_id: string
  destination: Coordinates
}): Promise<Site | null> {
  const repository = Factory.getRepository()
  const player = await repository.player.get(player_id)
  if (player.system_controlled) {
    return null
  }
  const destination_cell = await repository.cell.getCell({ coordinates: destination })
  const sites = await repository.site.listOnCell({ cell_id: destination_cell.id })
  const site = SiteService.pickVisibleOnCell(sites, player_id, now())
  if (site?.kind === 'public' && await repository.site.hasVisited({
    site_id: site.id,
    player_id,
  })) {
    throw new Error(SiteError.ALREADY_VISITED)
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

/** `collect` needs the destination cell explored by the player (slice 048). */
async function assertCollectDestination({
  player_id,
  destination,
}: {
  player_id: string
  destination: Coordinates
}): Promise<void> {
  const repository = Factory.getRepository()
  const [
    destination_cell,
    exploration
  ] = await Promise.all([
    repository.cell.getCell({ coordinates: destination }),
    repository.exploration.get({ player_id }),
  ])
  if (!exploration.cell_ids.includes(destination_cell.id)) {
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
 * targeted city included (slice 050). Concealed attacks never reach here.
 */
async function notifyIncomingAttack({
  defender_player_id,
  target_city_id,
  movement_id,
  arrive_at,
}: {
  defender_player_id: string
  target_city_id: string | null
  movement_id: string
  arrive_at: number
}): Promise<void> {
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
