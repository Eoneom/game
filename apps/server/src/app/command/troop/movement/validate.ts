import { Factory } from '#adapter/factory'
import { AppService } from '#app/service'
import {
  resolveAttackTarget,
  type ResolvedAttackTarget,
} from '#app/command/troop/movement/attack-target'
import { resolveSpyTarget } from '#app/command/troop/movement/spy-target'
import { resolveReinforceTarget } from '#app/command/troop/movement/reinforce-target'
import {
  assertSupportArmy,
  resolveSupportTarget,
} from '#app/command/troop/movement/support-target'
import { isFreeForPost } from '#app/command/troop/post/cell'
import { CombatError } from '#core/combat/error'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import type { CombatStrategy } from '#core/combat/value/combat-strategy'
import type { Stance } from '#core/expedition/constant/stance'
import { exchange_lot_size } from '#core/exchange/constant/lot'
import { GuildError } from '#core/guild/error'
import { IntelService } from '#core/intel/service'
import { OutpostError } from '#core/outpost/error'
import { SiteError } from '#core/site/error'
import { SiteService } from '#core/site/service'
import type { Site } from '#core/site/type'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopError } from '#core/troop/error'
import { FieldPostError } from '#core/troop/post/error'
import { TroopService } from '#core/troop/service'
import type { TroopCount } from '#core/troop/type'
import { WorldError } from '#core/world/error'
import type { Coordinates } from '#core/world/value/coordinates'
import { WorldEventError } from '#core/world-event/error'
import { WreckageError } from '#core/wreckage/error'
import type { Resource } from '#shared/resource'
import { now } from '#shared/time'
import {
  type AttackMode,
  DEFAULT_ATTACK_MODE,
  isAttackMode,
} from '#core/occupation/constant'
import { OccupationError } from '#core/occupation/error'

/**
 * Slice 070 §2.1: the attack mode of an attack. A city or a permanent outpost takes « Piller » (default) or « Occuper »;
 * « Occuper » toward a place in its répit is refused (`occupation:immune`). A liberation has no mode (its order is
 * « Libérer »), nor has a field stack or a camp.
 */
export async function resolveAttackMode({
  target,
  requested,
  at,
}: {
  target: ResolvedAttackTarget
  requested: AttackMode | null | undefined
  at: number
}): Promise<AttackMode | null> {
  if (!target.settlement || target.occupation?.role === 'liberation' || !target.target_id) {
    return null
  }
  const mode = isAttackMode(requested) ? requested : DEFAULT_ATTACK_MODE
  if (mode === 'occupy' && !target.occupation && await Factory.getOccupationPort().isImmune({
    kind: target.target_kind === BattleTargetKind.CITY ? 'city' : 'outpost',
    id: target.target_id,
  }, at)) {
    throw new Error(OccupationError.IMMUNE)
  }
  return mode
}

/** An open occupation on the cell held by the player or one of their allies (a reinforce target, slice 070 §3.2). */
async function isOwnOccupation({
  player_id,
  destination,
}: { player_id: string, destination: Coordinates }): Promise<boolean> {
  const repository = Factory.getRepository()
  const cell = await repository.cell.getCell({ coordinates: destination })
  const occupation = await Factory.getOccupationPort().openOnCell(cell.id)
  if (!occupation || occupation.owner_player_id === player_id) {
    return false
  }
  if (occupation.occupier_player_id === player_id) {
    return true
  }
  const [
    membership,
    occupier_membership,
  ] = await Promise.all([
    repository.alliance.findMembership(player_id),
    repository.alliance.findMembership(occupation.occupier_player_id),
  ])
  return Boolean(membership && occupier_membership && membership.alliance_id === occupier_membership.alliance_id)
}

/** Where the order comes from (slice 068 §5.2): a new movement, a redirection, or a departure from a post. */
export type OrderContext = 'create' | 'redirect' | 'post'

export interface ValidatedOrder {
  destination_known: boolean
  attack_target: ResolvedAttackTarget | null
  /** Slice 070: the attack mode of an attack on a city or a permanent outpost; `null` otherwise and for a liberation. */
  attack_mode: AttackMode | null
  expedition_site: Site | null
  /** Faction logistics bonus (slice 039): carrier capacity, non-combat speed. */
  logistics: { transport_capacity: number, non_combat_speed: number }
}

/** An own city or outpost on the cell. */
export async function isOwnSettlement({
  player_id,
  coordinates,
}: { player_id: string, coordinates: Coordinates }): Promise<boolean> {
  const repository = Factory.getRepository()
  const cell = await repository.cell.getCell({ coordinates })
  const [
    city,
    outpost,
  ] = await Promise.all([
    repository.city.searchByCell({ cell_id: cell.id }),
    repository.outpost.searchByCell({ cell_id: cell.id }),
  ])
  return Boolean(city?.isOwnedBy(player_id) || outpost?.isOwnedBy(player_id))
}

/**
 * `validateMovementOrder` (slice 068 §5.2): every rule of an order, shared by `createTroopMovement`, redirections and
 * departures from a post, so the error codes are the same everywhere. The movement cap, the troops on the origin and
 * the path are the callers' (a redirection keeps its slot and its troops).
 *
 * Cargo (§4.3): carried goods (a redirected movement's, a whole post's) may only ride on an order that can carry them:
 * `transport`, `caravan` (exact lots, 053), or a `base` to an own city or outpost (a deposit). Anything else gets
 * `troop:movement:transport-resources-not-allowed`.
 */
export async function validateMovementOrder({
  player_id,
  action,
  destination,
  move_troops,
  resources,
  combat_strategy,
  terraform_work_id,
  attack_mode: requested_attack_mode = null,
  context,
}: {
  player_id: string
  action: MovementAction
  origin: Coordinates
  destination: Coordinates
  move_troops: TroopCount[]
  resources: Resource
  combat_strategy?: CombatStrategy | null
  site_stance?: Stance
  terraform_work_id?: string
  /** Slice 070: « Piller » (default) or « Occuper ». */
  attack_mode?: AttackMode | null
  context: OrderContext
}): Promise<ValidatedOrder> {
  const repository = Factory.getRepository()
  const fog = Factory.getFogPort()

  // Exchange convoys are created by the system on each fill only (slice 035).
  if (action === MovementAction.EXCHANGE) {
    throw new Error(TroopError.MOVEMENT_ACTION_NOT_IMPLEMENTED)
  }
  // Terraform convoys come from an outpost improvement order only (slice 060), never a redirection.
  if (action === MovementAction.TERRAFORM && (!terraform_work_id || context === 'redirect')) {
    throw new Error(TroopError.MOVEMENT_ACTION_NOT_IMPLEMENTED)
  }

  // Slice 064: only an explore, a caravan sale or an interception reaches an Inconnu cell (system players know every cell).
  const destination_known = await fog.knows({
    player_id,
    coordinates: destination,
  })
  if (!destination_known && action !== MovementAction.EXPLORE && action !== MovementAction.CARAVAN && action !== MovementAction.INTERCEPT) {
    throw new Error(WorldError.CELL_UNKNOWN)
  }

  let attack_target: ResolvedAttackTarget | null = null
  let attack_mode: AttackMode | null = null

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
    attack_mode = await resolveAttackMode({
      target: attack_target,
      requested: requested_attack_mode,
      at: now(),
    })
  }

  // Slice 068: interceptions and ambushes need an army that may attack (024 composition) and a strategy.
  if (action === MovementAction.INTERCEPT || action === MovementAction.AMBUSH) {
    TroopService.assertAttackArmy({ move_troops })
    if (!combat_strategy) {
      throw new Error(CombatError.STRATEGY_REQUIRED)
    }
  }
  if (action === MovementAction.AMBUSH) {
    const cell = await repository.cell.getCell({ coordinates: destination })
    if (!await isFreeForPost({
      player_id,
      cell_id: cell.id,
    })) {
      throw new Error(FieldPostError.CELL_NOT_FREE)
    }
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
    // Slice 070: the occupier and their allies reinforce an occupation garrison.
    // Carriers may come too: they haul the tribute (§4.2).
    if (await isOwnOccupation({
      player_id,
      destination,
    })) {
      if (!move_troops.some(troop => troop.count > 0)) {
        throw new Error(TroopError.NOT_ENOUGH_TROOPS)
      }
    } else {
      await resolveReinforceTarget({
        player_id,
        destination,
      })
      TroopService.assertReinforcementArmy({ move_troops })
    }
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

  // Slice 049: an explore to a cell with a visible site is an expedition; public sites refuse temporary outpost.
  const expedition_site = action === MovementAction.EXPLORE
    ? await resolveExpeditionSite({
      player_id,
      destination,
      destination_known,
      with_diggers: move_troops.some(troop => troop.count > 0 && troop.code === TroopCode.DIGGERS_DIGGER),
    })
    : null
  let deposit = false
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
    deposit = context !== 'create' && await isOwnSettlement({
      player_id,
      coordinates: destination,
    })
  }

  // Faction logistics bonus (slice 039): carrier capacity now, non-combat speed at creation.
  const logistics = await AppService.getLogisticsModifier({ player_id })

  if (deposit) {
    // Slice 068 §4.3: a whole post or a redirected movement brings its cargo home; it must still fit the carriers.
    if (TroopService.getTransportLoad({ resources }) > TroopService.getTotalTransportCapacity({
      troops: move_troops,
      carrier_capacity_multiplier: logistics.transport_capacity,
    })) {
      throw new Error(TroopError.TRANSPORT_CAPACITY_EXCEEDED)
    }
  } else {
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
  }

  return {
    destination_known,
    attack_target,
    attack_mode,
    expedition_site,
    logistics,
  }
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
