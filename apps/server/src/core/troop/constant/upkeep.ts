/**
 * Troop upkeep (slice 077). Relative imports only: shared with the web through `@server-core/troop/constant/upkeep`.
 */
import { TroopCode } from './code'

/** Documentation of the table below: 1 % of the 034 resource value (`plastic + mushroom + 5 × plasma`) per game hour. */
export const TROOP_UPKEEP_RATE = 0.01

/**
 * Mushroom per game hour per unit, before reductions: `round(1 % × value, 2)` of today's `troop_costs`. Stored as
 * constants so a later rebalance of costs does not move upkeep by accident (a core test checks the rule).
 */
export const TROOP_UPKEEP: Record<TroopCode, number> = {
  // Scouts.
  [TroopCode.EXPLORER]: 0.13,
  [TroopCode.SEEKER]: 0.13,
  [TroopCode.ASH_EMISSARY]: 0.13,
  [TroopCode.DRIFTING_SPORE]: 0.13,
  [TroopCode.SENTINEL]: 0.13,
  // Founders.
  [TroopCode.SETTLER]: 300,
  [TroopCode.ASSEMBLER]: 300,
  [TroopCode.PYRE_PILGRIM]: 300,
  [TroopCode.SEED_BEARER]: 300,
  [TroopCode.FIELD_ENGINEER]: 300,
  // Carriers.
  [TroopCode.LIGHT_TRANSPORTER]: 25,
  [TroopCode.HAULER]: 25,
  [TroopCode.BONE_CART]: 25,
  [TroopCode.MYCELIAL_PORTER]: 25,
  [TroopCode.SUPPLY_TRUCK]: 25,
  // Cultivators.
  [TroopCode.FARMER]: 15,
  [TroopCode.HARVESTER]: 15,
  [TroopCode.SPORE_ACOLYTE]: 15,
  [TroopCode.SYMBIONT_GROWER]: 15,
  [TroopCode.QUARTERMASTER]: 15,
  // Salvagers.
  [TroopCode.RECYCLER]: 15,
  [TroopCode.RECLAIMER]: 15,
  [TroopCode.SCRAP_LECTOR]: 15,
  [TroopCode.DECOMPOSER]: 15,
  [TroopCode.SCRAPPER]: 15,
  // Combat units.
  [TroopCode.LEGIONNAIRE]: 25,
  [TroopCode.INTERCEPTOR]: 27.5,
  [TroopCode.SHOCK_TROOPER]: 25,
  [TroopCode.ASSAULT_BEHEMOTH]: 25,
  [TroopCode.WAR_MACHINE]: 25,
  [TroopCode.DISRUPTOR]: 25.25,
  [TroopCode.PRIME_UNIT]: 25,
  [TroopCode.STRIKER_DRONE]: 27.5,
  [TroopCode.PENITENT_HORDE]: 25,
  [TroopCode.WRAITH_LANCER]: 27.5,
  [TroopCode.HEMORRHAGE_CULTIST]: 25,
  [TroopCode.CINDER_TITAN]: 25,
  [TroopCode.ROOT_WARDEN]: 18.8,
  [TroopCode.SPORE_SWARM]: 20.6,
  [TroopCode.FUNGAL_COLOSSUS]: 18.75,
  [TroopCode.TOXIC_HOWLER]: 18.75,
  [TroopCode.GRENADIER]: 31.2,
  [TroopCode.DRAGOON]: 34.4,
  [TroopCode.SIEGE_TANK]: 31.25,
  [TroopCode.MOBILE_MORTAR]: 31.25,
  // Guild exclusives (slice 056).
  [TroopCode.BUILDERS_ENGINEER]: 20,
  [TroopCode.MERCHANTS_CARAVAN]: 110,
  [TroopCode.HAULERS_MEGAHAULER]: 155,
  [TroopCode.ARMY_ELITE]: 37.5,
  [TroopCode.ARMY_BREACHER]: 43,
  [TroopCode.DIGGERS_DIGGER]: 18,
  [TroopCode.SHADOWS_SHADE]: 2,
  [TroopCode.SHADOWS_SCAVENGER]: 40,
}

/** Réfectoire: upkeep ÷ `(1 + 0.08 × level)` for the troops En ville in its city. */
export const REFECTORY_UPKEEP_BONUS_PER_LEVEL = 0.08
/** Rationnement: upkeep ÷ `(1 + 0.05 × level)` for every troop of the Player. */
export const RATIONING_UPKEEP_BONUS_PER_LEVEL = 0.05
/** Vivres de campagne: upkeep ÷ `(1 + 0.05 × level)` for the Player's troops En campagne. */
export const FIELD_RATIONS_UPKEEP_BONUS_PER_LEVEL = 0.05

/** One `troop.upkeep` tick per game minute (real: `max(5 s, 60 s / gameTimeScale)`). */
export const UPKEEP_TICK_GAME_MS = 60_000
/** `low_reserves` once reserves fall to 12 game hours; re-armed above 24 h or after a fully Fed game hour. */
export const UPKEEP_LOW_RESERVES_HOURS = 12
export const UPKEEP_LOW_RESERVES_REARM_HOURS = 24
/** Game hours of Shortage before the first Desertion. */
export const UPKEEP_SHORTAGE_GRACE_HOURS = 6
/** Desertion per game hour at coverage 0: `4 % × (1 − coverage)` of the stationed units. */
export const DESERTION_RATE_PER_HOUR = 0.04
/** A desertion summary every 6 game hours while the Shortage lasts. */
export const DESERTION_REPORT_EVERY_HOURS = 6
/** Upkeep is shown but not charged for 72 real hours: at the deploy, and for every new Player. */
export const UPKEEP_FREE_PERIOD_MS = 72 * 60 * 60 * 1000

/** `1 + bonus × level`, never below 1. */
const divisor = (bonus: number, level: number): number => 1 + bonus * Math.max(0, level)

export const refectoryDivisor = (level: number): number => divisor(REFECTORY_UPKEEP_BONUS_PER_LEVEL, level)
export const rationingDivisor = (level: number): number => divisor(RATIONING_UPKEEP_BONUS_PER_LEVEL, level)
export const fieldRationsDivisor = (level: number): number => divisor(FIELD_RATIONS_UPKEEP_BONUS_PER_LEVEL, level)

/** The reduction a divisor gives, 0 to 1 (`1 − 1 / divisor`): Réfectoire 10 → 0.444. */
export const upkeepReduction = (divisor_value: number): number => 1 - 1 / divisor_value
