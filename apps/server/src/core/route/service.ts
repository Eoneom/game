import {
  ROUTE_INTERVAL_MAX_MS,
  ROUTE_INTERVAL_MIN_MS,
  ROUTE_MAX_INTEGER,
  ROUTE_NAME_MAX_LENGTH,
  ROUTE_ORIGIN_FILL_MAX,
  ROUTE_ORIGIN_FILL_MIN,
  ROUTE_RESOURCES,
} from '#core/route/constant'
import { RouteError } from '#core/route/error'
import type {
  RouteAmounts,
  RouteCargo,
  RouteCarrier,
  RouteEndpointKind,
  RouteResource,
  RouteRule,
  RouteSkipReason,
} from '#core/route/type'
import { TroopCode } from '#core/troop/constant/code'
import { TroopRole } from '#core/troop/constant/role'
import { TroopService } from '#core/troop/service'
import type { TroopCount } from '#core/troop/type'
import type {
  Resource,
  WarehouseCapacity,
} from '#shared/resource'

/** Who owns the destination, seen from the route's owner. */
export type RouteDestinationRelation = 'self' | 'ally' | 'other'

const DAY_MS = 24 * 3_600_000

const isBoundedInteger = (value: unknown, min: number, max: number): value is number => typeof value === 'number'
  && Number.isInteger(value) && value >= min && value <= max

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
  && !Array.isArray(value)

const isRouteResource = (value: unknown): value is RouteResource => (ROUTE_RESOURCES as readonly unknown[]).includes(value)

export const NO_ROUTE_AMOUNTS: RouteAmounts = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

/** Pure rules of resource routes (slice 061). */
export class RouteService {
  /** « Origine → Destination », cut to the name limit. */
  static defaultName({
    origin, destination 
  }: { origin: string, destination: string }): string {
    return `${origin} → ${destination}`.slice(0, ROUTE_NAME_MAX_LENGTH)
  }

  /** A trimmed name of 1–40 characters, `null` for none (the default name applies). */
  static assertName(raw: unknown): string | null {
    if (raw === undefined || raw === null) {
      return null
    }
    if (typeof raw !== 'string') {
      throw new Error(RouteError.INVALID_NAME)
    }
    const name = raw.trim().replace(/\s+/g, ' ')
    if (name.length > ROUTE_NAME_MAX_LENGTH) {
      throw new Error(RouteError.INVALID_NAME)
    }
    return name === '' ? null : name
  }

  /** Every resource optional (0); integers ≥ 0; at least one amount above 0. */
  static assertCargo(raw: unknown): RouteCargo {
    if (!isRecord(raw)) {
      throw new Error(RouteError.INVALID_CARGO)
    }
    const cargo = {} as RouteCargo
    for (const resource of ROUTE_RESOURCES) {
      const entry = raw[resource] ?? {}
      if (!isRecord(entry)) {
        throw new Error(RouteError.INVALID_CARGO)
      }
      const amount = entry.amount ?? 0
      const reserve = entry.reserve ?? 0
      if (!isBoundedInteger(amount, 0, ROUTE_MAX_INTEGER) || !isBoundedInteger(reserve, 0, ROUTE_MAX_INTEGER)) {
        throw new Error(RouteError.INVALID_CARGO)
      }
      cargo[resource] = {
        amount,
        reserve,
      }
    }
    if (ROUTE_RESOURCES.every(resource => cargo[resource].amount === 0)) {
      throw new Error(RouteError.INVALID_CARGO)
    }
    return cargo
  }

  static assertRule(raw: unknown): RouteRule {
    if (!isRecord(raw)) {
      throw new Error(RouteError.INVALID_RULE)
    }
    switch (raw.kind) {
    case 'interval':
      if (isBoundedInteger(raw.every_ms, ROUTE_INTERVAL_MIN_MS, ROUTE_INTERVAL_MAX_MS)) {
        return {
          kind: 'interval',
          every_ms: raw.every_ms,
        }
      }
      break
    case 'origin_fill':
      if (isBoundedInteger(raw.percent, ROUTE_ORIGIN_FILL_MIN, ROUTE_ORIGIN_FILL_MAX)) {
        return {
          kind: 'origin_fill',
          percent: raw.percent,
        }
      }
      break
    case 'destination_below':
      if (isRouteResource(raw.resource) && isBoundedInteger(raw.amount, 1, ROUTE_MAX_INTEGER)) {
        return {
          kind: 'destination_below',
          resource: raw.resource,
          amount: raw.amount,
        }
      }
      break
    }
    throw new Error(RouteError.INVALID_RULE)
  }

  /** Carrier-role codes (guild carriers included), whole counts ≥ 1, merged per code; at least one unit. */
  static assertCarriers(raw: unknown): RouteCarrier[] {
    if (!Array.isArray(raw)) {
      throw new Error(RouteError.CARRIERS_UNAVAILABLE)
    }
    const counts = new Map<TroopCode, number>()
    for (const entry of raw) {
      if (!isRecord(entry) || !(Object.values(TroopCode) as unknown[]).includes(entry.code)) {
        throw new Error(RouteError.CARRIERS_UNAVAILABLE)
      }
      const code = entry.code as TroopCode
      if (TroopService.roleFor(code) !== TroopRole.CARRIER || !isBoundedInteger(entry.count, 0, ROUTE_MAX_INTEGER)) {
        throw new Error(RouteError.CARRIERS_UNAVAILABLE)
      }
      counts.set(code, (counts.get(code) ?? 0) + entry.count)
    }
    const carriers = [ ...counts.entries() ]
      .filter(([
        , count 
      ]) => count > 0)
      .map(([
        code,
        count,
      ]) => ({
        code,
        count,
      }))
    if (carriers.length === 0) {
      throw new Error(RouteError.CARRIERS_UNAVAILABLE)
    }
    return carriers
  }

  /**
   * Allowed pairs (§1): outpost → own city or an ally's city; city → own city, own outpost or an ally's city; never
   * the origin itself.
   */
  static assertDestination({
    origin_kind,
    destination_kind,
    relation,
    same_place,
  }: {
    origin_kind: RouteEndpointKind
    destination_kind: RouteEndpointKind
    relation: RouteDestinationRelation
    same_place: boolean
  }): void {
    if (same_place) {
      throw new Error(RouteError.INVALID_DESTINATION)
    }
    if (relation === 'other') {
      throw new Error(destination_kind === 'city' ? RouteError.NOT_ALLY : RouteError.INVALID_DESTINATION)
    }
    if (destination_kind === 'outpost' && (relation !== 'self' || origin_kind !== 'city')) {
      throw new Error(RouteError.INVALID_DESTINATION)
    }
  }

  /** Outposts store no water (010): no water cargo nor water threshold toward an outpost. */
  static assertNoWaterToOutpost({
    cargo,
    rule,
    destination_kind,
  }: {
    cargo: RouteCargo
    rule: RouteRule
    destination_kind: RouteEndpointKind
  }): void {
    if (destination_kind !== 'outpost') {
      return
    }
    if (cargo.water.amount > 0 || (rule.kind === 'destination_below' && rule.resource === 'water')) {
      throw new Error(RouteError.WATER_TO_OUTPOST)
    }
  }

  static amountsOf(cargo: RouteCargo): RouteAmounts {
    return {
      plastic: cargo.plastic.amount,
      mushroom: cargo.mushroom.amount,
      plasma: cargo.plasma.amount,
      water: cargo.water.amount,
    }
  }

  static capacityOf({
    carriers,
    carrier_capacity_multiplier = 1,
  }: {
    carriers: TroopCount[]
    carrier_capacity_multiplier?: number
  }): number {
    return TroopService.getTotalTransportCapacity({
      troops: carriers,
      carrier_capacity_multiplier,
    })
  }

  /** One full trip (transport weights of 010) must fit the assigned carriers. */
  static assertCapacity({
    cargo,
    carriers,
    carrier_capacity_multiplier = 1,
  }: {
    cargo: RouteCargo
    carriers: TroopCount[]
    carrier_capacity_multiplier?: number
  }): void {
    const load = TroopService.getTransportLoad({ resources: this.amountsOf(cargo) })
    if (load > this.capacityOf({
      carriers,
      carrier_capacity_multiplier,
    })) {
      throw new Error(RouteError.CAPACITY_EXCEEDED)
    }
  }

  /**
   * `send = min(amount, stock − reserve)` per carried resource, never negative (§2). Nothing to send: « Réserve
   * atteinte » when a carried resource is in stock but held by its reserve, else « Rien à transporter ».
   */
  static computeSend({
    cargo,
    stock,
  }: {
    cargo: RouteCargo
    stock: Resource
  }): { send: RouteAmounts, skip: RouteSkipReason | null } {
    const send = { ...NO_ROUTE_AMOUNTS }
    let held_by_reserve = false
    for (const resource of ROUTE_RESOURCES) {
      const {
        amount, reserve 
      } = cargo[resource]
      if (amount <= 0) {
        continue
      }
      const in_stock = Math.max(0, Math.floor(stock[resource]))
      send[resource] = Math.max(0, Math.min(amount, in_stock - reserve))
      if (send[resource] === 0 && in_stock > 0 && reserve > 0) {
        held_by_reserve = true
      }
    }
    const total = ROUTE_RESOURCES.reduce((sum, resource) => sum + send[resource], 0)
    if (total > 0) {
      return {
        send,
        skip: null,
      }
    }
    return {
      send,
      skip: held_by_reserve ? 'reserve_reached' : 'nothing_to_carry',
    }
  }

  /** Trims a load to `capacity` (carriers lost since the route was set up), resource order, whole units. */
  static fitToCapacity({
    send,
    capacity,
  }: {
    send: RouteAmounts
    capacity: number
  }): RouteAmounts {
    let room = capacity
    const fitted = { ...NO_ROUTE_AMOUNTS }
    for (const resource of ROUTE_RESOURCES) {
      const weight = TroopService.getTransportLoad({
        resources: {
          ...NO_ROUTE_AMOUNTS,
          [resource]: 1,
        },
      })
      const units = Math.max(0, Math.min(send[resource], Math.floor(room / weight)))
      fitted[resource] = units
      room -= units * weight
    }
    return fitted
  }

  /** The fullest of the plastic and mushroom warehouses, in % (0 without a warehouse). */
  static originFillPercent({
    stock,
    capacity,
  }: {
    stock: Resource
    capacity: WarehouseCapacity
  }): number {
    const plastic = capacity.plastic > 0 ? stock.plastic / capacity.plastic : 0
    const mushroom = capacity.mushroom > 0 ? stock.mushroom / capacity.mushroom : 0
    return Math.max(plastic, mushroom) * 100
  }

  /** Next interval departure: at once for a route that never left, else `interval_ms` after the last one. */
  static intervalDueAt({
    last_departure_at,
    interval_ms,
  }: {
    last_departure_at: number | null
    interval_ms: number
  }): number | null {
    return last_departure_at === null ? null : last_departure_at + interval_ms
  }

  /** Whether the departure rule holds (§2.1). Inputs a rule does not use may be `null`. */
  static ruleHolds({
    rule,
    at,
    last_departure_at,
    interval_ms,
    origin_fill,
    destination_stock,
  }: {
    rule: RouteRule
    at: number
    last_departure_at: number | null
    /** `rule.every_ms` scaled by `GAME_TIME_SCALE`. */
    interval_ms: number
    origin_fill: number | null
    destination_stock: Resource | null
  }): boolean {
    switch (rule.kind) {
    case 'interval': {
      const due_at = this.intervalDueAt({
        last_departure_at,
        interval_ms,
      })
      return due_at === null || at >= due_at
    }
    case 'origin_fill':
      return origin_fill !== null && origin_fill >= rule.percent
    case 'destination_below':
      return destination_stock !== null && destination_stock[rule.resource] < rule.amount
    }
  }

  /** Trips per day of an interval route (preview). */
  static tripsPerDay(every_ms: number): number {
    return DAY_MS / every_ms
  }

  /**
   * Carriers lost in battle leave the route (§3): each assigned count is capped by what is `available` for it at the
   * origin (stack minus every other reservation).
   */
  static reconcileCarriers({
    assigned,
    available,
  }: {
    assigned: RouteCarrier[]
    available: TroopCount[]
  }): { carriers: RouteCarrier[], changed: boolean } {
    const free = new Map(available.map(troop => [
      troop.code,
      troop.count,
    ]))
    let changed = false
    const carriers: RouteCarrier[] = []
    for (const carrier of assigned) {
      const count = Math.min(carrier.count, Math.max(0, free.get(carrier.code) ?? 0))
      if (count !== carrier.count) {
        changed = true
      }
      if (count > 0) {
        carriers.push({
          code: carrier.code,
          count,
        })
      }
    }
    return {
      carriers,
      changed,
    }
  }

  /** Whether `available` covers every assigned count. */
  static carriersAvailable({
    carriers,
    available,
  }: {
    carriers: RouteCarrier[]
    available: TroopCount[]
  }): boolean {
    return carriers.every(carrier => (available.find(troop => troop.code === carrier.code)?.count ?? 0) >= carrier.count)
  }
}
