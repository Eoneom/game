import { troop_role, TroopRole } from '#core/troop/constant/role'
import { TroopCode } from '#core/troop/constant/code'
import {
  AMBUSH_SIGHTING_DETECTION,
  FIELD_POST_MAX_STAY_MS,
  type FieldPostKind,
  type FieldPostResume,
  POST_SCOUT_VISION_RADIUS,
} from '#core/troop/post/constant'
import type { FieldPost } from '#core/troop/post/entity'
import { TroopService } from '#core/troop/service'
import type { CombatStrategy } from '#core/combat/value/combat-strategy'
import type { Coordinates } from '#core/world/value/coordinates'
import type { Resource } from '#shared/resource'

type Stack = { code: TroopCode, count: number }

const alive = (troops: Stack[]): Stack[] => troops.filter(troop => troop.count > 0)

const EMPTY_CARGO: Resource = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

const sameResume = (left: FieldPostResume | null, right: FieldPostResume | null): boolean => Boolean(left && right
  && left.action === right.action
  && left.destination.x === right.destination.x
  && left.destination.y === right.destination.y)

const manhattan = (left: Coordinates, right: Coordinates): number => Math.abs(left.x - right.x) + Math.abs(left.y - right.y)

/** Rules of field posts (slices 064 / 068) that need no storage. */
export class FieldPostService {
  /** Every surviving unit has the `scout` role. */
  static isScoutOnly(troops: Stack[]): boolean {
    const living = alive(troops)
    return living.length > 0 && living.every(troop => troop_role[troop.code] === TroopRole.SCOUT)
  }

  static hasScout(troops: Stack[]): boolean {
    return alive(troops).some(troop => troop_role[troop.code] === TroopRole.SCOUT)
  }

  /** Made only of Ombres (slice 056): hidden from viewers below Détection 5. */
  static isShadeOnly(troops: Stack[]): boolean {
    const living = alive(troops)
    return living.length > 0 && living.every(troop => troop.code === TroopCode.SHADOWS_SHADE)
  }

  /**
   * Slice 064 §5: an explore party stays in reconnaissance when it is scout-only, carries nothing, belongs to a human
   * and stands on a cell with no settlement and no other player's stationary troops.
   */
  static canStay({
    troops,
    cargo,
    system_controlled,
    cell_has_settlement,
    cell_has_foreign_troops,
  }: {
    troops: Stack[]
    cargo: Resource
    system_controlled: boolean
    cell_has_settlement: boolean
    cell_has_foreign_troops: boolean
  }): boolean {
    const carries = cargo.plastic > 0 || cargo.mushroom > 0 || cargo.plasma > 0 || cargo.water > 0
    return !system_controlled && !carries && !cell_has_settlement && !cell_has_foreign_troops && this.isScoutOnly(troops)
  }

  /** A post with a scout watches its neighbours; without, it only knows its own cell (slice 068). */
  static visionRadius(troops: Stack[]): number {
    return this.hasScout(troops) ? POST_SCOUT_VISION_RADIUS : 0
  }

  static hasCargo(cargo: Resource): boolean {
    return cargo.plastic > 0 || cargo.mushroom > 0 || cargo.plasma > 0 || cargo.water > 0
  }

  static addCargo(left: Resource, right: Resource): Resource {
    return {
      plastic: left.plastic + right.plastic,
      mushroom: left.mushroom + right.mushroom,
      plasma: left.plasma + right.plasma,
      water: left.water + right.water,
    }
  }

  /** The error code when the stack cannot attack (024 composition: ≥ 1 combat unit, no scout), else `null`. */
  static attackProblem(troops: Stack[]): string | null {
    try {
      TroopService.assertAttackArmy({ move_troops: alive(troops) })
      return null
    } catch (err) {
      return (err as Error).message
    }
  }

  /** The carriers of `troops` can carry `cargo` (transport weights, 010); no cargo always fits. */
  static canCarry({
    troops,
    cargo,
    carrier_capacity_multiplier = 1,
  }: {
    troops: Stack[]
    cargo: Resource
    carrier_capacity_multiplier?: number
  }): boolean {
    if (!this.hasCargo(cargo)) {
      return true
    }
    return TroopService.getTransportLoad({ resources: cargo }) <= TroopService.getTotalTransportCapacity({
      troops: alive(troops),
      carrier_capacity_multiplier,
    })
  }

  /**
   * Carried goods are not a stock (slice 068 decision « Cargo loot »): the winner's carriers take 100 % of them up to
   * `capacity` (units), plastic → mushroom → plasma → water, with no ratio and no shelter. `left` is what stays.
   */
  static lootCargo(cargo: Resource, capacity: number): { loot: Resource, left: Resource } {
    let remaining = Math.max(0, Math.floor(capacity))
    const loot: Resource = { ...EMPTY_CARGO }
    const left: Resource = { ...cargo }
    for (const key of [
      'plastic',
      'mushroom',
      'plasma',
      'water',
    ] as const) {
      const taken = Math.min(Math.max(0, Math.floor(left[key])), remaining)
      loot[key] = taken
      left[key] -= taken
      remaining -= taken
    }
    return {
      loot,
      left,
    }
  }

  /** A new post holding a halted movement (slice 068 §3.2 rule 3), `hold` unless told otherwise. */
  static create({
    id,
    player_id,
    cell_id,
    coordinates,
    at,
    kind = 'halt',
    cargo = EMPTY_CARGO,
    resume = null,
  }: {
    id: string
    player_id: string
    cell_id: string
    coordinates: Coordinates
    at: number
    kind?: FieldPostKind
    cargo?: Resource
    resume?: FieldPostResume | null
  }): FieldPost {
    return {
      id,
      player_id,
      cell_id,
      coordinates,
      kind,
      stance: 'hold',
      combat_strategy: null,
      intercept_movement_id: null,
      intercept_meet_at: null,
      cargo,
      resume,
      arrived_at: at,
      expires_at: this.expiresAt(at),
    }
  }

  /**
   * Troops joining an existing post of their owner (slice 068 §3.2 rule 2): cargo added, `kind` stays
   * `reconnaissance` only when both are, the resume order kept only when both orders are the same, the stay reset.
   */
  static merge(post: FieldPost, incoming: { kind: FieldPostKind, cargo: Resource, resume: FieldPostResume | null, at: number }): FieldPost {
    return {
      ...post,
      kind: post.kind === 'reconnaissance' && incoming.kind === 'reconnaissance' ? 'reconnaissance' : 'halt',
      cargo: this.addCargo(post.cargo, incoming.cargo),
      resume: sameResume(post.resume, incoming.resume) ? post.resume : null,
      expires_at: this.expiresAt(incoming.at),
    }
  }

  /** The post switches to `ambush` with its strategy, or back to `hold` (slice 068 §4.3). */
  static withStance(post: FieldPost, stance: 'hold' | 'ambush', combat_strategy: CombatStrategy | null): FieldPost {
    return {
      ...post,
      kind: 'halt',
      stance,
      combat_strategy: stance === 'ambush' ? combat_strategy : null,
      intercept_movement_id: null,
      intercept_meet_at: null,
    }
  }

  /**
   * Whether another player sees an ambush post (§7.3): from effective Détection 3, or on the viewer's (or an ally's)
   * territory whatever the Détection. Other stances are always shown.
   */
  static isShownTo(post: Pick<FieldPost, 'stance'>, { detection, on_viewer_territory }: { detection: number, on_viewer_territory: boolean }): boolean {
    return post.stance !== 'ambush' || on_viewer_territory || detection >= AMBUSH_SIGHTING_DETECTION
  }

  static expiresAt(from: number): number {
    return from + FIELD_POST_MAX_STAY_MS
  }

  static extend(post: FieldPost, at: number): FieldPost {
    return {
      ...post,
      expires_at: this.expiresAt(at),
    }
  }

  /**
   * Where troops leaving a field cell go home: the nearest own city (Manhattan), else the nearest own outpost;
   * `null` when the player holds no settlement.
   */
  static nearestHome<T extends { coordinates: Coordinates }>({
    from,
    cities,
    outposts,
  }: {
    from: Coordinates
    cities: T[]
    outposts: T[]
  }): T | null {
    const pool = cities.length > 0 ? cities : outposts
    let best: T | null = null
    for (const place of pool) {
      if (!best || manhattan(place.coordinates, from) < manhattan(best.coordinates, from)) {
        best = place
      }
    }
    return best
  }
}
