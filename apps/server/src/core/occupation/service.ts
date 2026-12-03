/**
 * Occupation rules (slice 070 §3–§5): garrison power, required power, coverage, resistance, sabotage, the revolt's
 * militia and the tribute. Pure functions; the server sends the computed values to the web.
 */
import { troop_characteristics } from '#core/troop/constant/characteristic'
import { CombatRole } from '#core/troop/constant/combat-role'
import type { TroopCode } from '#core/troop/constant/code'
import {
  MILITIA_ATTACK,
  MILITIA_LIFE,
  OCCUPATION_POLICY_RULES,
  type OccupationPolicy,
  RESISTANCE_CALM_PER_HOUR,
  RESISTANCE_MAX,
  RESISTANCE_SHORTFALL_PER_HOUR,
  SABOTAGE_MAX_RATE,
  SABOTAGE_MIN_RATE,
  TRIBUTE_CAP_HOURS,
  type TributeStock,
} from '#core/occupation/constant'

type Stack = { code: TroopCode, count: number, player_id?: string }

const HOUR_MS = 60 * 60 * 1000

export const EMPTY_TRIBUTE: TributeStock = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

const isCombat = (code: TroopCode): boolean => troop_characteristics[code].combat_role === CombatRole.COMBAT

/** One combat unit's readable power: `attack_capacity + life` (`life_capacity ?? defense_capacity`, 024). */
export const unitPower = (code: TroopCode): number => {
  const characteristic = troop_characteristics[code]
  return characteristic.attack_capacity + (characteristic.life_capacity ?? characteristic.defense_capacity)
}

/** `Σ count × (attack + life)` over combat stacks; no modifier, a readable number rather than a forecast. */
export const garrisonPower = (stacks: Stack[]): number => stacks
  .filter(stack => stack.count > 0 && isCombat(stack.code))
  .reduce((sum, stack) => sum + stack.count * unitPower(stack.code), 0)

/** Combat units of the stacks. */
export const combatUnits = (stacks: Stack[]): number => stacks
  .filter(stack => stack.count > 0 && isCombat(stack.code))
  .reduce((sum, stack) => sum + stack.count, 0)

/** One militia unit's power. */
const MILITIA_UNIT_POWER = MILITIA_ATTACK + MILITIA_LIFE

/** The militia's full power: what keeps the resistance from rising faster. */
export const requiredPower = (full_militia: number): number => Math.max(0, full_militia) * MILITIA_UNIT_POWER

/** `garrison / required`; a place without militia (never) counts as covered. */
export const coverage = ({
  garrison_power,
  required_power,
}: { garrison_power: number, required_power: number }): number => required_power > 0 ? garrison_power / required_power : 1

/**
 * Resistance growth per hour: the policy base, + 10 × shortfall below the requirement, − 1.5 × the excess up to twice
 * the requirement.
 */
export const resistanceGrowthPerHour = ({
  policy,
  coverage: c,
}: { policy: OccupationPolicy, coverage: number }): number => OCCUPATION_POLICY_RULES[policy].resistance_per_hour
  + RESISTANCE_SHORTFALL_PER_HOUR * Math.max(0, 1 - c)
  - RESISTANCE_CALM_PER_HOUR * Math.min(1, Math.max(0, c - 1))

export const clampResistance = (value: number): number => Math.min(RESISTANCE_MAX, Math.max(0, value))

/** Resistance after `elapsed_ms` of game time at a constant growth. */
export const advanceResistance = ({
  resistance,
  growth_per_hour,
  elapsed_ms,
}: { resistance: number, growth_per_hour: number, elapsed_ms: number }): number =>
  clampResistance(resistance + growth_per_hour * Math.max(0, elapsed_ms) / HOUR_MS)

/** Hourly sabotage rate: `max(0.5 %, resistance / 100 × 4 %)`. */
export const sabotageRatePerHour = (resistance: number): number =>
  Math.max(SABOTAGE_MIN_RATE, clampResistance(resistance) / RESISTANCE_MAX * SABOTAGE_MAX_RATE)

/** Combat units sabotage kills over `elapsed_ms`, whole units, the fraction carried over. */
export const sabotageLosses = ({
  combat_units,
  resistance,
  elapsed_ms,
  carry,
}: { combat_units: number, resistance: number, elapsed_ms: number, carry: number }): { losses: number, carry: number } => {
  if (combat_units <= 0) {
    return {
      losses: 0,
      carry: 0,
    }
  }
  const owed = carry + combat_units * sabotageRatePerHour(resistance) * Math.max(0, elapsed_ms) / HOUR_MS
  const losses = Math.min(combat_units, Math.floor(owed + 1e-9))
  return {
    losses,
    carry: Math.max(0, owed - losses),
  }
}

/**
 * Takes `losses` combat units from the largest stacks first (one at a time, so ties split evenly); carriers and every
 * non-combat unit are spared. Returns the losses per stack index.
 */
export const distributeSabotage = (stacks: Stack[], losses: number): number[] => {
  const left = stacks.map(stack => isCombat(stack.code) ? Math.max(0, stack.count) : 0)
  const taken = stacks.map(() => 0)
  let remaining = losses
  while (remaining > 0) {
    let best = -1
    for (let index = 0; index < left.length; index++) {
      if (left[index] > 0 && (best === -1 || left[index] > left[best])) {
        best = index
      }
    }
    if (best === -1) {
      break
    }
    left[best] -= 1
    taken[best] += 1
    remaining -= 1
  }
  return taken
}

/** The revolt's militia: current count × (1 + resistance / 100), rounded down. */
export const insurgentMilitia = ({
  militia,
  resistance,
}: { militia: number, resistance: number }): number => Math.floor(Math.max(0, militia) * (1 + clampResistance(resistance) / RESISTANCE_MAX) + 1e-9)

/** The insurgent side's readable power: boosted militia plus the owner's hidden combat units. */
export const insurgentPower = ({
  militia,
  resistance,
  hidden,
}: { militia: number, resistance: number, hidden: Stack[] }): number =>
  insurgentMilitia({
    militia,
    resistance,
  }) * MILITIA_UNIT_POWER + garrisonPower(hidden)

/** Tribute cap: 24 h of the policy share of the production per second. */
export const tributeCap = ({
  earnings_per_second,
  policy,
}: { earnings_per_second: TributeStock, policy: OccupationPolicy }): TributeStock => {
  const share = OCCUPATION_POLICY_RULES[policy].share
  const seconds = TRIBUTE_CAP_HOURS * 60 * 60
  return {
    plastic: Math.max(0, earnings_per_second.plastic) * share * seconds,
    mushroom: Math.max(0, earnings_per_second.mushroom) * share * seconds,
    plasma: Math.max(0, earnings_per_second.plasma) * share * seconds,
    water: Math.max(0, earnings_per_second.water) * share * seconds,
  }
}

const RESOURCES = [
  'plastic',
  'mushroom',
  'plasma',
  'water',
] as const

/**
 * Splits a gathering tick's production (`produced`, what reached the stock) between the place and the tribute: the
 * policy share goes to the tribute until the cap, the rest stays. Returns what the tribute takes from the stock.
 */
export const splitTribute = ({
  produced,
  tribute,
  cap,
  policy,
}: { produced: TributeStock, tribute: TributeStock, cap: TributeStock, policy: OccupationPolicy }): TributeStock => {
  const share = OCCUPATION_POLICY_RULES[policy].share
  const taken = { ...EMPTY_TRIBUTE }
  for (const key of RESOURCES) {
    const wanted = Math.max(0, produced[key]) * share
    const room = Math.max(0, cap[key] - tribute[key])
    taken[key] = Math.min(wanted, room)
  }
  return taken
}

/** Every resource of the tribute at (or above) its cap, with a production to tax. */
export const isTributeFull = ({
  tribute,
  cap,
}: { tribute: TributeStock, cap: TributeStock }): boolean => {
  const taxed = RESOURCES.filter(key => cap[key] > 0)
  return taxed.length > 0 && taxed.every(key => tribute[key] >= cap[key] - 1e-6)
}

export const addTribute = (left: TributeStock, right: TributeStock): TributeStock => ({
  plastic: left.plastic + right.plastic,
  mushroom: left.mushroom + right.mushroom,
  plasma: left.plasma + right.plasma,
  water: left.water + right.water,
})

export const tributeTotal = (tribute: TributeStock): number => tribute.plastic + tribute.mushroom + tribute.plasma + tribute.water

/**
 * What carriers take from the tribute stock, whole units in the 024 order (plastic, mushroom, plasma, water), up to
 * `capacity` units.
 */
export const takeTribute = ({
  tribute,
  capacity,
}: { tribute: TributeStock, capacity: number }): { taken: TributeStock, left: TributeStock } => {
  let remaining = Math.max(0, Math.floor(capacity))
  const taken = { ...EMPTY_TRIBUTE }
  const left = { ...tribute }
  for (const key of RESOURCES) {
    const amount = Math.min(Math.floor(Math.max(0, tribute[key])), remaining)
    taken[key] = amount
    left[key] = Math.max(0, tribute[key] - amount)
    remaining -= amount
  }
  return {
    taken,
    left,
  }
}
