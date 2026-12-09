import {
  DESERTION_RATE_PER_HOUR,
  fieldRationsDivisor,
  rationingDivisor,
  refectoryDivisor,
  TROOP_UPKEEP,
  UPKEEP_SHORTAGE_GRACE_HOURS,
} from '#core/troop/constant/upkeep'
import type { TroopCode } from '#core/troop/constant/code'
import type {
  DesertionLoss,
  UpkeepStatus,
} from '#core/troop/view'

/** The two upkeep positions of a troop (§1.1). */
export type UpkeepPosition = 'en_ville' | 'en_campagne'

/** The city a stack stands on, as the upkeep reads it. */
export interface UpkeepCityPlace {
  owner_player_id: string
  refectory_level: number
  /** The occupier of an open occupation of the city (070), `null` otherwise. */
  occupier_player_id: string | null
}

/**
 * Position of a stack (§1.1): En ville on an own city or an ally's city (a Reinforcement, the host's Réfectoire);
 * En campagne in a movement, on an outpost, a Field post, any other cell, or a city under occupation (the Réfectoire
 * never works for the Occupier, nor in an occupied city).
 */
export function upkeepPosition({
  in_movement,
  city,
}: {
  in_movement: boolean
  city: UpkeepCityPlace | null
}): { position: UpkeepPosition, refectory_level: number } {
  if (in_movement || !city || city.occupier_player_id !== null) {
    return {
      position: 'en_campagne',
      refectory_level: 0,
    }
  }
  return {
    position: 'en_ville',
    refectory_level: city.refectory_level,
  }
}

/** The stack owner's technologies that lower the Upkeep. */
export interface UpkeepLevels {
  rationing_level: number
  field_rations_level: number
}

/** `count × TROOP_UPKEEP[code] / rationing_divisor / position_divisor`, mushroom per game hour. */
export function stackUpkeep({
  code,
  count,
  position,
  refectory_level,
  levels,
}: {
  code: TroopCode
  count: number
  position: UpkeepPosition
  refectory_level: number
  levels: UpkeepLevels
}): number {
  if (count <= 0) {
    return 0
  }
  const position_divisor = position === 'en_ville'
    ? refectoryDivisor(refectory_level)
    : fieldRationsDivisor(levels.field_rations_level)
  return count * TROOP_UPKEEP[code] / rationingDivisor(levels.rationing_level) / position_divisor
}

/** One stack of a Player with its position. */
export interface UpkeepStack {
  code: TroopCode
  count: number
  position: UpkeepPosition
  refectory_level: number
}

export interface PlayerUpkeepRates {
  total: number
  en_ville: number
  en_campagne: number
  /** Before every reduction. */
  raw: number
}

export const NO_UPKEEP: PlayerUpkeepRates = {
  total: 0,
  en_ville: 0,
  en_campagne: 0,
  raw: 0,
}

/** The Player's Upkeep per game hour: the sum over their stacks. */
export function playerUpkeep(stacks: UpkeepStack[], levels: UpkeepLevels): PlayerUpkeepRates {
  const rates = { ...NO_UPKEEP }
  for (const stack of stacks) {
    if (stack.count <= 0) {
      continue
    }
    const upkeep = stackUpkeep({
      ...stack,
      levels,
    })
    rates.total += upkeep
    rates.raw += stack.count * TROOP_UPKEEP[stack.code]
    if (stack.position === 'en_ville') {
      rates.en_ville += upkeep
    } else {
      rates.en_campagne += upkeep
    }
  }
  return rates
}

/** A city of the Player as the shares and the debit read it. */
export interface UpkeepCity {
  city_id: string
  /** Gross mushroom production per game hour (`P_i`); per game minute for `distributeDebit` — any unit works. */
  production: number
  /** Mushroom stock (`S_i`). */
  stock: number
}

export interface UpkeepShares {
  fed: boolean
  /** Mushroom per game hour each city pays, by city id. */
  shares: Map<string, number>
  /** `U − ΣP`, 0 when Fed. */
  deficit: number
  /** `ΣS / D` in game hours, `null` when Fed. */
  reserves_hours: number | null
}

/**
 * Who pays (§1.3). Fed (`U ≤ ΣP`): `U × P_i / ΣP`. Deficit: the whole production plus the deficit drawn from the
 * stocks in proportion to them (equally by production, then evenly, when every stock is empty).
 */
export function upkeepShares(cities: UpkeepCity[], upkeep: number): UpkeepShares {
  const production = cities.reduce((sum, city) => sum + city.production, 0)
  const shares = new Map<string, number>()
  if (upkeep <= production) {
    for (const city of cities) {
      shares.set(city.city_id, production > 0 ? upkeep * city.production / production : 0)
    }
    return {
      fed: true,
      shares,
      deficit: 0,
      reserves_hours: null,
    }
  }
  const deficit = upkeep - production
  const stock = cities.reduce((sum, city) => sum + Math.max(0, city.stock), 0)
  for (const city of cities) {
    const weight = stock > 0
      ? Math.max(0, city.stock) / stock
      : production > 0 ? city.production / production : 1 / cities.length
    shares.set(city.city_id, city.production + deficit * weight)
  }
  return {
    fed: false,
    shares,
    deficit,
    reserves_hours: stock / deficit,
  }
}

/**
 * Splits `total` whole units by `weights`, by largest remainder: floors first, then one more unit each to the largest
 * fractions (ties to the lower `order` index). Each share stays within its `cap` when given.
 */
export function largestRemainder({
  total,
  weights,
  caps,
}: {
  total: number
  weights: number[]
  caps?: number[]
}): number[] {
  const sum = weights.reduce((acc, weight) => acc + Math.max(0, weight), 0)
  const shares = weights.map(() => 0)
  if (total <= 0 || sum <= 0) {
    return shares
  }
  const exact = weights.map(weight => total * Math.max(0, weight) / sum)
  exact.forEach((value, index) => {
    shares[index] = Math.min(Math.floor(value), caps?.[index] ?? Number.POSITIVE_INFINITY)
  })
  let left = total - shares.reduce((acc, share) => acc + share, 0)
  const order = exact
    .map((value, index) => ({
      index,
      fraction: value - Math.floor(value),
    }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index)
  for (const { index } of order) {
    if (left <= 0) {
      break
    }
    if (shares[index] < (caps?.[index] ?? Number.POSITIVE_INFINITY) && weights[index] > 0) {
      shares[index] += 1
      left -= 1
    }
  }
  return shares
}

export interface DebitResult {
  /** Whole units each city pays, by city id. */
  paid: Map<string, number>
  unpaid: number
}

/**
 * `distributeDebit` (§2.2): `W` whole units over the Player's cities (sorted by id for the ties). Pass 1 by production
 * (each capped by its stock); pass 2 the rest from the stocks left, in proportion to them; what is left is unpaid, which
 * only happens when every stock is empty.
 */
export function distributeDebit(whole: number, cities: UpkeepCity[]): DebitResult {
  const sorted = [ ...cities ].sort((a, b) => a.city_id.localeCompare(b.city_id))
  const stocks = sorted.map(city => Math.max(0, Math.floor(city.stock)))
  const paid = sorted.map(() => 0)
  if (whole > 0) {
    const by_production = largestRemainder({
      total: whole,
      weights: sorted.map(city => Math.max(0, city.production)),
    })
    by_production.forEach((target, index) => {
      paid[index] = Math.min(target, stocks[index])
    })
    const rest = whole - paid.reduce((sum, value) => sum + value, 0)
    if (rest > 0) {
      const left = stocks.map((stock, index) => stock - paid[index])
      const by_stock = largestRemainder({
        total: Math.min(rest, left.reduce((sum, value) => sum + value, 0)),
        weights: left,
        caps: left,
      })
      by_stock.forEach((value, index) => {
        paid[index] += value
      })
    }
  }
  const total_paid = paid.reduce((sum, value) => sum + value, 0)
  return {
    paid: new Map(sorted.map((city, index) => [
      city.city_id,
      paid[index],
    ])),
    unpaid: Math.max(0, whole - total_paid),
  }
}

/** A stationed stack Desertion may take from. */
export interface DesertionStack {
  id: string
  code: TroopCode
  count: number
  /** Units Desertion may not take: reserved carriers, or the whole stack on a cell with a battle in progress. */
  protected_count: number
}

export interface DesertionResult {
  deserters: number
  /** Units taken from each stack, in the order given. */
  taken: number[]
  carry: number
}

/**
 * Desertion of one hungry hour (§3.3): `owed = carry + 4 % × (1 − coverage) × stationed`, `floor(owed)` desert, spread
 * over the eligible units in proportion to the counts by largest remainder (ties: the higher `TROOP_UPKEEP`, then the
 * code). What cannot be taken stays in the carry; never more than 4 % of the stationed units in one hour.
 */
export function desertionLosses({
  stacks,
  coverage,
  carry,
}: {
  stacks: DesertionStack[]
  coverage: number
  carry: number
}): DesertionResult {
  const stationed = stacks.reduce((sum, stack) => sum + Math.max(0, stack.count), 0)
  const rate = DESERTION_RATE_PER_HOUR * (1 - Math.min(1, Math.max(0, coverage)))
  const owed = Math.max(0, carry) + rate * stationed
  const cap = Math.max(1, Math.floor(DESERTION_RATE_PER_HOUR * stationed))
  const wanted = Math.min(Math.floor(owed), cap)
  // Ties of the largest remainder: the higher upkeep first, then the code.
  const order = stacks
    .map((stack, index) => ({
      stack,
      index,
    }))
    .sort((a, b) => TROOP_UPKEEP[b.stack.code] - TROOP_UPKEEP[a.stack.code] || a.stack.code.localeCompare(b.stack.code) || a.stack.id.localeCompare(b.stack.id))
  const eligible = order.map(({ stack }) => Math.max(0, stack.count - stack.protected_count))
  const available = eligible.reduce((sum, value) => sum + value, 0)
  const deserters = Math.min(wanted, available)
  const shares = largestRemainder({
    total: deserters,
    weights: eligible,
    caps: eligible,
  })
  const taken = stacks.map(() => 0)
  order.forEach(({ index }, position) => {
    taken[index] = shares[position]
  })
  return {
    deserters,
    taken,
    carry: Math.min(cap, owed - deserters),
  }
}

/** What Desertion and its reports keep between ticks (`desertion_pending_json`). */
export interface UpkeepDesertionPending {
  /** Units lost since the last `desertion` report. */
  losses: DesertionLoss[]
  /** Coverage of each hungry hour since the last report. */
  coverages: number[]
  /** Units lost since the Shortage started. */
  total: number
  /** The first desertion of this Shortage was reported. */
  first_reported: boolean
  /** Coverage of the last hourly evaluation, `null` before the first. */
  last_coverage: number | null
}

export const EMPTY_DESERTION_PENDING: UpkeepDesertionPending = {
  losses: [],
  coverages: [],
  total: 0,
  first_reported: false,
  last_coverage: null,
}

/** Adds losses to a list, merged by code and place. */
export function mergeLosses(into: DesertionLoss[], losses: DesertionLoss[]): DesertionLoss[] {
  const merged = into.map(loss => ({ ...loss }))
  for (const loss of losses) {
    const same = merged.find(entry => entry.code === loss.code && entry.coordinates.x === loss.coordinates.x && entry.coordinates.y === loss.coordinates.y)
    if (same) {
      same.count += loss.count
    } else {
      merged.push({ ...loss })
    }
  }
  return merged
}

/** One `player_upkeep` row. Rates are mushroom per game hour. */
export interface PlayerUpkeepState {
  player_id: string
  charge_from: number
  charged_at: number
  carry: number
  rate_per_hour: number
  raw_rate_per_hour: number
  en_ville_per_hour: number
  en_campagne_per_hour: number
  mushroom_production_per_hour: number
  hour_started_at: number
  hour_owed: number
  hour_paid: number
  shortage_since: number | null
  low_reserves_warned: boolean
  desertion_carry: number
  desertion_pending: UpkeepDesertionPending
  desertion_reported_at: number | null
}

/** A new row: charged from `at + free_period_ms` (§Rollout). */
export function initialUpkeepState({
  player_id,
  at,
  free_period_ms,
}: {
  player_id: string
  at: number
  free_period_ms: number
}): PlayerUpkeepState {
  return {
    player_id,
    charge_from: at + free_period_ms,
    charged_at: at,
    carry: 0,
    rate_per_hour: 0,
    raw_rate_per_hour: 0,
    en_ville_per_hour: 0,
    en_campagne_per_hour: 0,
    mushroom_production_per_hour: 0,
    hour_started_at: at,
    hour_owed: 0,
    hour_paid: 0,
    shortage_since: null,
    low_reserves_warned: false,
    desertion_carry: 0,
    desertion_pending: EMPTY_DESERTION_PENDING,
    desertion_reported_at: null,
  }
}

/** Status of a Player (§3.1); `game_hour_ms` is one game hour in real ms. */
export function upkeepStatus({
  state,
  at,
  game_hour_ms,
}: {
  state: Pick<PlayerUpkeepState, 'charge_from' | 'rate_per_hour' | 'mushroom_production_per_hour' | 'shortage_since'>
  at: number
  game_hour_ms: number
}): UpkeepStatus {
  if (at < state.charge_from) {
    return 'free'
  }
  if (state.shortage_since !== null) {
    return at - state.shortage_since >= UPKEEP_SHORTAGE_GRACE_HOURS * game_hour_ms ? 'desertion' : 'shortage'
  }
  return state.rate_per_hour > state.mushroom_production_per_hour ? 'deficit' : 'fed'
}

/** `U / ΣP`: 0 without upkeep, `null` with upkeep but no production. */
export function upkeepShareOfProduction({
  rate_per_hour,
  mushroom_production_per_hour,
}: Pick<PlayerUpkeepState, 'rate_per_hour' | 'mushroom_production_per_hour'>): number | null {
  if (rate_per_hour <= 0) {
    return 0
  }
  return mushroom_production_per_hour > 0 ? rate_per_hour / mushroom_production_per_hour : null
}
