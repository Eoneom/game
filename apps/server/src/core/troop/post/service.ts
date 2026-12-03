import { troop_role, TroopRole } from '#core/troop/constant/role'
import { TroopCode } from '#core/troop/constant/code'
import { FIELD_POST_MAX_STAY_MS } from '#core/troop/post/constant'
import type { FieldPost } from '#core/troop/post/entity'
import { RECONNAISSANCE_VISION_RADIUS } from '#core/world/fog/constant'
import type { Coordinates } from '#core/world/value/coordinates'
import type { Resource } from '#shared/resource'

type Stack = { code: TroopCode, count: number }

const alive = (troops: Stack[]): Stack[] => troops.filter(troop => troop.count > 0)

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
    return this.hasScout(troops) ? RECONNAISSANCE_VISION_RADIUS : 0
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
