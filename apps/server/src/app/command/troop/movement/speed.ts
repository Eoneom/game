import { Factory } from '#adapter/factory'
import { AppService } from '#app/service'
import type { TroopCode } from '#core/troop/constant/code'
import { TroopService } from '#core/troop/service'
import type { Coordinates } from '#core/world/value/coordinates'

/** Every speed factor of a departure (slice 068 §5.3 step 2), as `createTroopMovement` reads them. */
export interface DepartureSpeed {
  propulsion_level: number
  non_combat_speed_multiplier: number
  /** Relic (050, `city` scope only when leaving the holding city) × guild (056). */
  relic_speed_multiplier: number
}

/**
 * The speed of troops leaving `origin` for `destination` now: Propulsion (027), faction logistics (039), relic speed
 * (050) and guild speed (056). Storm and mist (053) depend on the destination: see `durationOf`.
 */
export async function departureSpeed({
  player_id,
  origin,
  destination,
  troop_codes,
  is_return = false,
}: {
  player_id: string
  origin: Coordinates
  destination: Coordinates
  troop_codes: TroopCode[]
  is_return?: boolean
}): Promise<DepartureSpeed> {
  const [
    propulsion_level,
    logistics,
    relic_speed_multiplier,
    guild_speed_multiplier,
  ] = await Promise.all([
    AppService.getTacticalPropulsionLevel({ player_id }),
    AppService.getLogisticsModifier({ player_id }),
    AppService.getRelicSpeedMultiplier({
      player_id,
      origin,
      troop_codes,
    }),
    AppService.getGuildSpeedMultiplier({
      player_id,
      origin,
      destination,
      troop_codes,
      is_return,
    }),
  ])
  return {
    propulsion_level,
    non_combat_speed_multiplier: logistics.non_combat_speed,
    relic_speed_multiplier: relic_speed_multiplier * guild_speed_multiplier,
  }
}

/** Travel time over path cost `distance` from `origin` to `destination` at `at` (storm and mist included, 053). */
export function durationOf({
  speed,
  troop_codes,
  distance,
  origin,
  destination,
  at,
}: {
  speed: DepartureSpeed
  troop_codes: TroopCode[]
  distance: number
  origin: Coordinates
  destination: Coordinates
  at: number
}): number {
  return TroopService.getMovementDuration({
    distance,
    troop_codes,
    ...speed,
    duration_multiplier: Factory.getWorldEventService().getMovementDurationMultiplier(origin, destination, at),
  })
}
