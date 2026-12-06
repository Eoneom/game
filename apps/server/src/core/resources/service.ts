import {
  STARTING_MUSHROOM,
  STARTING_PLASTIC
} from '#core/city/constant'
import { CityError } from '#core/city/error'
import { Resource, WarehouseCapacity } from '#shared/resource'

/**
 * A pulse rewrites a stock for its idle resources (rate ≤ 0) only once their stored gathering clock lags by this much,
 * so a fully idle settlement is written about once a minute and a rate that starts later never pays for more than about
 * a minute of idle time (gathering precision fix, slice 006).
 */
export const IDLE_GATHER_CLOCK_REFRESH_MS = 60_000

export type ResourceStockState = {
  plastic: number
  mushroom: number
  plasma: number
  water: number
  last_plastic_gather: number
  last_mushroom_gather: number
  last_plasma_gather: number
  last_water_gather: number
}

export class ResourcesService {
  static randomIntInclusive({
    max,
    random = Math.random
  }: {
    max: number
    random?: () => number
  }): number {
    return Math.floor(random() * (max + 1))
  }

  /** Initial stock for a new world cell: independent random amounts per resource in [0, STARTING_*]. */
  static randomResourceStockState({
    gather_at,
    random = Math.random
  }: {
    gather_at: number
    random?: () => number
  }): ResourceStockState {
    return {
      plastic: ResourcesService.randomIntInclusive({
        max: STARTING_PLASTIC,
        random 
      }),
      mushroom: ResourcesService.randomIntInclusive({
        max: STARTING_MUSHROOM,
        random 
      }),
      plasma: 0,
      water: 0,
      last_plastic_gather: gather_at,
      last_mushroom_gather: gather_at,
      last_plasma_gather: gather_at,
      last_water_gather: gather_at
    }
  }

  static firstCityCanonicalResourceStockState({ gather_at }: {
    gather_at: number
  }): ResourceStockState {
    return {
      plastic: STARTING_PLASTIC,
      mushroom: STARTING_MUSHROOM,
      plasma: 0,
      water: 0,
      last_plastic_gather: gather_at,
      last_mushroom_gather: gather_at,
      last_plasma_gather: gather_at,
      last_water_gather: gather_at
    }
  }

  static emptyResourceStockState({ gather_at }: {
    gather_at: number
  }): ResourceStockState {
    return {
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 0,
      last_plastic_gather: gather_at,
      last_mushroom_gather: gather_at,
      last_plasma_gather: gather_at,
      last_water_gather: gather_at
    }
  }

  /**
   * Gathers a stock up to `gather_at_time` (slice 006, gathering precision fix of 2026-12-06):
   * - **Whole units on an absolute grid.** A resource produced at `rate` per second earns its k-th unit at the instant
   *   `k × 1000 / rate` ms since the epoch. A gather credits the grid instants in `(last, at]` and moves the clock to
   *   `at`, so the fraction of a unit in progress is never lost: over any run of gathers the credited total is
   *   `floor(rate × elapsed)` within one unit, whatever the pulse spacing. A rate change shifts the grid by less than
   *   one unit. With no whole unit due the clock stays where it is.
   * - **Idle resources.** A rate ≤ 0 moves the clock to `at`, so a later rate never applies to the idle time.
   * - **Warehouses** (plastic, mushroom). A stock at or above capacity gains nothing and its clock moves to `at`
   *   (production while full is lost); units that would exceed capacity fill it and the excess is lost. A stock above
   *   capacity (an exchange delivery, slice 035) never shrinks. Plasma and water are not capped.
   *
   * `changed`: an amount grew (tribute and `*ResourcesGathered` events). `write`: the row must be saved by a pulse —
   * an amount grew, the clock of a producing resource moved, or an idle clock lags by `IDLE_GATHER_CLOCK_REFRESH_MS`.
   */
  static gatherResourceStock({
    state,
    gather_at_time,
    earnings_per_second,
    warehouses_capacity
  }: {
    state: ResourceStockState
    gather_at_time: number
    earnings_per_second: Resource
    warehouses_capacity: WarehouseCapacity
  }): {
    next: ResourceStockState
    changed: boolean
    write: boolean
  } {
    const plastic = ResourcesService.gatherResource({
      amount: state.plastic,
      last_gather: state.last_plastic_gather,
      earnings_per_second: earnings_per_second.plastic,
      gather_at_time,
      capacity: warehouses_capacity.plastic
    })
    const mushroom = ResourcesService.gatherResource({
      amount: state.mushroom,
      last_gather: state.last_mushroom_gather,
      earnings_per_second: earnings_per_second.mushroom,
      gather_at_time,
      capacity: warehouses_capacity.mushroom
    })
    const plasma = ResourcesService.gatherResource({
      amount: state.plasma,
      last_gather: state.last_plasma_gather,
      earnings_per_second: earnings_per_second.plasma,
      gather_at_time
    })
    const water = ResourcesService.gatherResource({
      amount: state.water,
      last_gather: state.last_water_gather,
      earnings_per_second: earnings_per_second.water,
      gather_at_time
    })
    const gathered = [
      plastic,
      mushroom,
      plasma,
      water
    ]

    return {
      next: ResourcesService.normalizeResourceStockState({
        plastic: plastic.amount,
        mushroom: mushroom.amount,
        plasma: plasma.amount,
        water: water.amount,
        last_plastic_gather: plastic.last_gather,
        last_mushroom_gather: mushroom.last_gather,
        last_plasma_gather: plasma.last_gather,
        last_water_gather: water.last_gather
      }),
      changed: gathered.some(resource => resource.changed),
      write: gathered.some(resource => resource.write)
    }
  }

  /** Stock columns are Postgres integers; troop rates can be fractional. */
  static normalizeResourceStockState(state: ResourceStockState): ResourceStockState {
    return {
      ...state,
      plastic: Math.floor(state.plastic),
      mushroom: Math.floor(state.mushroom),
      plasma: Math.floor(state.plasma),
      water: Math.floor(state.water),
    }
  }

  static purchaseResourceStock({
    state,
    resource
  }: {
    state: ResourceStockState
    resource: Resource
  }): ResourceStockState {
    if (
      state.plastic < resource.plastic ||
      state.mushroom < resource.mushroom ||
      state.plasma < resource.plasma ||
      state.water < resource.water
    ) {
      throw new Error(CityError.NOT_ENOUGH_RESOURCES)
    }
    return {
      ...state,
      plastic: state.plastic - resource.plastic,
      mushroom: state.mushroom - resource.mushroom,
      plasma: state.plasma - resource.plasma,
      water: state.water - resource.water
    }
  }

  static refundResourceStock({
    state,
    resource
  }: {
    state: ResourceStockState
    resource: Resource
  }): ResourceStockState {
    return {
      ...state,
      plastic: state.plastic + resource.plastic,
      mushroom: state.mushroom + resource.mushroom,
      plasma: state.plasma + resource.plasma,
      water: state.water + resource.water
    }
  }

  static depositUpToCapacity({
    state,
    resource,
    warehouses_capacity
  }: {
    state: ResourceStockState
    resource: Resource
    warehouses_capacity: WarehouseCapacity
  }): {
    next: ResourceStockState
    deposited: Resource
    remaining: Resource
  } {
    const plastic_deposited = Math.min(
      resource.plastic,
      Math.max(0, warehouses_capacity.plastic - state.plastic)
    )
    const mushroom_deposited = Math.min(
      resource.mushroom,
      Math.max(0, warehouses_capacity.mushroom - state.mushroom)
    )
    const plasma_deposited = resource.plasma
    // Cities store unlimited water; outposts pass `water: 0` (they do not store water, slice 035).
    const water_deposited = warehouses_capacity.water === undefined
      ? resource.water
      : Math.min(resource.water, Math.max(0, warehouses_capacity.water - state.water))

    return {
      next: {
        ...state,
        plastic: state.plastic + plastic_deposited,
        mushroom: state.mushroom + mushroom_deposited,
        plasma: state.plasma + plasma_deposited,
        water: state.water + water_deposited
      },
      deposited: {
        plastic: plastic_deposited,
        mushroom: mushroom_deposited,
        plasma: plasma_deposited,
        water: water_deposited
      },
      remaining: {
        plastic: resource.plastic - plastic_deposited,
        mushroom: resource.mushroom - mushroom_deposited,
        plasma: 0,
        water: resource.water - water_deposited
      }
    }
  }

  static computeWarehouseFullInSeconds({
    space_remaining,
    earnings_per_second,
  }: {
    space_remaining: number
    earnings_per_second: number
  }): number {
    const remaining = Math.max(0, space_remaining)
    if (remaining === 0) {
      return 0
    }
    if (earnings_per_second <= 0) {
      return 0
    }
    return remaining / earnings_per_second
  }

  /** One resource of `gatherResourceStock`. */
  private static gatherResource({
    amount,
    last_gather,
    earnings_per_second,
    gather_at_time,
    capacity
  }: {
    amount: number
    last_gather: number
    earnings_per_second: number
    gather_at_time: number
    /** Warehouse capacity; absent = unlimited (plasma, water). */
    capacity?: number
  }): {
    amount: number
    last_gather: number
    changed: boolean
    write: boolean
  } {
    const unchanged = {
      amount,
      last_gather,
      changed: false,
      write: false
    }
    if (!(earnings_per_second > 0)) {
      // Idle: the clock follows `at`, so a later rate does not pay for this time. The row is only rewritten for it
      // once the stored clock lags by the refresh delay.
      return gather_at_time > last_gather
        ? {
          amount,
          last_gather: gather_at_time,
          changed: false,
          write: gather_at_time - last_gather >= IDLE_GATHER_CLOCK_REFRESH_MS
        }
        : unchanged
    }
    if (gather_at_time <= last_gather) {
      return unchanged
    }
    const moved = {
      amount,
      last_gather: gather_at_time,
      changed: false,
      write: true
    }
    if (capacity !== undefined && amount >= capacity) {
      // Full: production is lost, and the clock moves so it is not credited once room is made.
      return moved
    }
    const units = ResourcesService.unitsOnGrid({
      at: gather_at_time,
      earnings_per_second
    }) - ResourcesService.unitsOnGrid({
      at: last_gather,
      earnings_per_second
    })
    if (units <= 0) {
      return unchanged
    }
    const gained = capacity !== undefined && units > capacity - amount
      ? Math.max(0, Math.floor(capacity - amount))
      : units
    return {
      ...moved,
      amount: amount + gained,
      changed: gained > 0
    }
  }

  /**
   * Whole units a resource produced at this rate has earned from the epoch to `at` (ms). Gathers subtract two of these,
   * so the fraction of a unit in progress at `last` carries over to the next gather. The same expression is used for
   * both ends, so the float rounding of an instant is the same whichever gather reads it.
   */
  private static unitsOnGrid({
    at,
    earnings_per_second
  }: {
    at: number
    earnings_per_second: number
  }): number {
    return Math.floor(at * earnings_per_second / 1000)
  }
}
