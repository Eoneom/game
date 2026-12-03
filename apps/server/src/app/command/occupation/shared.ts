import { Factory } from '#adapter/factory'
import { AppService } from '#app/service'
import type { SettlementRef } from '#app/port/repository/occupation'
import {
  currentMilitia,
  fullMilitia,
} from '#core/city/militia'
import type { CombatModifiers } from '#core/combat/type/battle-stack'
import type { CombatStrategy } from '#core/combat/value/combat-strategy'
import { AppEvent } from '#core/events'
import { OccupationError } from '#core/occupation/error'
import { RelicModifiers } from '#core/relic/modifiers'
import {
  MILITIA_RECOVERY_MS,
  OCCUPATION_POLICY_RULES,
  type OccupationEndReason,
  type TributeStock,
} from '#core/occupation/constant'
import type { Occupation } from '#core/occupation/entity'
import {
  advanceResistance,
  combatUnits,
  coverage,
  garrisonPower,
  insurgentPower,
  requiredPower,
  resistanceGrowthPerHour,
  sabotageRatePerHour,
} from '#core/occupation/service'
import { OutpostType } from '#core/outpost/constant/type'
import { RankingService } from '#core/ranking/service'
import { CombatRole } from '#core/troop/constant/combat-role'
import { troop_characteristics } from '#core/troop/constant/characteristic'
import type { TroopEntity } from '#core/troop/entity'
import type { Coordinates } from '#core/world/value/coordinates'
import {
  gameTimeScale,
  scaleGameDurationMs,
} from '#shared/game-time-scale'

/** Militia recovery in real time (game time scaled). */
export const militiaRecoveryMs = (): number => scaleGameDurationMs(MILITIA_RECOVERY_MS)

/** Game time elapsed over a real duration (the resistance and sabotage rates are per game hour). */
export const gameElapsedMs = (real_ms: number): number => Math.max(0, real_ms) * gameTimeScale

/** Resistance as of `at`: the stored value advanced at the growth of the current coverage. */
export const resistanceAt = ({
  occupation,
  growth_per_hour,
  at,
}: { occupation: Occupation, growth_per_hour: number, at: number }): number => advanceResistance({
  resistance: occupation.resistance,
  growth_per_hour,
  elapsed_ms: gameElapsedMs(at - occupation.resistance_at),
})

export const isCombatTroop = (troop: { code: TroopEntity['code'] }): boolean =>
  troop_characteristics[troop.code].combat_role === CombatRole.COMBAT

/** A city or a permanent outpost as the occupation rules need it. */
export interface OccupiablePlace {
  ref: SettlementRef
  name: string | null
  cell_id: string
  coordinates: Coordinates
  owner_player_id: string
  /** `false` for a temporary camp: no militia, never occupied. */
  occupiable: boolean
  default_combat_strategy: CombatStrategy | null
}

export async function loadPlace(ref: SettlementRef): Promise<OccupiablePlace> {
  const repository = Factory.getRepository()
  if (ref.kind === 'city') {
    const city = await repository.city.get(ref.id)
    const cell = await repository.cell.getById(city.cell_id)
    return {
      ref,
      name: city.name,
      cell_id: city.cell_id,
      coordinates: cell.coordinates,
      owner_player_id: city.player_id,
      occupiable: true,
      default_combat_strategy: city.default_combat_strategy,
    }
  }
  const outpost = await repository.outpost.getById(ref.id)
  const cell = await repository.cell.getById(outpost.cell_id)
  return {
    ref,
    name: null,
    cell_id: outpost.cell_id,
    coordinates: cell.coordinates,
    owner_player_id: outpost.player_id,
    occupiable: outpost.type === OutpostType.PERMANENT,
    default_combat_strategy: outpost.default_combat_strategy,
  }
}

/** A city's development: its building value in 034 points. */
async function cityBuildingPoints(city_id: string): Promise<number> {
  const buildings = await Factory.getRepository().building.list({ city_id })
  const value = buildings.reduce((sum, building) => sum + RankingService.buildingValue({
    code: building.code,
    level: building.level,
  }), 0)
  return RankingService.points(value)
}

/** Full militia of a city (from its building points) or of an outpost (flat, none for a camp). */
export async function fullMilitiaOf(ref: SettlementRef): Promise<number> {
  if (ref.kind === 'city') {
    return fullMilitia({
      kind: 'city',
      building_points: await cityBuildingPoints(ref.id),
    })
  }
  const outpost = await Factory.getRepository().outpost.getById(ref.id)
  return fullMilitia({
    kind: 'outpost',
    permanent: outpost.type === OutpostType.PERMANENT,
  })
}

/** Current militia of a place: stored count plus linear regrowth, capped at the full value. */
export async function currentMilitiaOf(ref: SettlementRef, at: number): Promise<{ current: number, full: number }> {
  const full = await fullMilitiaOf(ref)
  if (full <= 0) {
    return {
      current: 0,
      full,
    }
  }
  const state = await Factory.getRepository().occupation.getSettlementState(ref)
  return {
    current: currentMilitia({
      state: state.militia,
      full,
      at,
      recovery_ms: militiaRecoveryMs(),
    }),
    full,
  }
}

/** The player and the members of their alliance (the player alone without one). */
export async function allianceIds(player_id: string): Promise<string[]> {
  const repository = Factory.getRepository()
  const membership = await repository.alliance.findMembership(player_id)
  if (!membership) {
    return [ player_id ]
  }
  const members = await repository.alliance.listMembers(membership.alliance_id)
  return [ ...new Set([
    player_id,
    ...members.map(member => member.player_id),
  ]) ]
}

/** Stationary rows on the occupied cell: the garrison (occupier and the occupier's allies) and the owner's. */
export async function occupationTroops(occupation: Occupation): Promise<{ garrison: TroopEntity[], owner: TroopEntity[] }> {
  const repository = Factory.getRepository()
  const [
    rows,
    occupier_side,
  ] = await Promise.all([
    repository.troop.listAllInCell({ cell_id: occupation.cell_id }),
    allianceIds(occupation.occupier_player_id),
  ])
  const stationed = rows.filter(row => row.movement_id === null && row.count > 0)
  const side = new Set(occupier_side)
  side.delete(occupation.owner_player_id)
  return {
    garrison: stationed.filter(row => side.has(row.player_id)),
    owner: stationed.filter(row => row.player_id === occupation.owner_player_id),
  }
}

/** What an occupation looks like now: powers, coverage, growth, sabotage. */
interface OccupationReading {
  full_militia: number
  militia: number
  garrison_power: number
  garrison_combat_units: number
  required_power: number
  coverage: number
  growth_per_hour: number
  sabotage_rate_per_hour: number
  hidden_power: number
  insurgent_power: number
}

export async function readOccupation(occupation: Occupation, at: number): Promise<OccupationReading & { garrison: TroopEntity[], hidden: TroopEntity[] }> {
  const [
    militia,
    troops,
  ] = await Promise.all([
    currentMilitiaOf({
      kind: occupation.location_kind,
      id: occupation.location_id,
    }, at),
    occupationTroops(occupation),
  ])
  const hidden = troops.owner.filter(isCombatTroop)
  const garrison_power = garrisonPower(troops.garrison)
  const required_power = requiredPower(militia.full)
  const c = coverage({
    garrison_power,
    required_power,
  })
  return {
    full_militia: militia.full,
    militia: militia.current,
    garrison_power,
    garrison_combat_units: combatUnits(troops.garrison),
    required_power,
    coverage: c,
    growth_per_hour: resistanceGrowthPerHour({
      policy: occupation.policy,
      coverage: c,
    }),
    sabotage_rate_per_hour: sabotageRatePerHour(occupation.resistance),
    hidden_power: garrisonPower(hidden),
    insurgent_power: insurgentPower({
      militia: militia.current,
      resistance: occupation.resistance,
      hidden,
    }),
    garrison: troops.garrison,
    hidden,
  }
}

const tributeShare = (occupation: Occupation): number => OCCUPATION_POLICY_RULES[occupation.policy].share

/** Players who hear about an occupation starting or ending: both sides and their alliances. */
export async function occupationAudience(occupation: Occupation): Promise<string[]> {
  const [
    owner_side,
    occupier_side,
  ] = await Promise.all([
    allianceIds(occupation.owner_player_id),
    allianceIds(occupation.occupier_player_id),
  ])
  return [ ...new Set([
    ...owner_side,
    ...occupier_side,
  ]) ]
}

export type OccupationAlert = 'resistance_high' | 'coverage_low' | 'revolt' | 'liberation' | 'tribute_full' | 'troops_waiting'

interface OccupationEventSummary {
  id: string
  location: { kind: SettlementRef['kind'], id: string, name: string | null }
  coordinates: Coordinates
  owner_player_id: string
  occupier_player_id: string
}

const summaryOf = (occupation: Occupation, name: string | null): OccupationEventSummary => ({
  id: occupation.id,
  location: {
    kind: occupation.location_kind,
    id: occupation.location_id,
    name,
  },
  coordinates: occupation.coordinates,
  owner_player_id: occupation.owner_player_id,
  occupier_player_id: occupation.occupier_player_id,
})

/** `occupation:updated` to the owner and the occupier (after the commit), optionally with a radio alert. */
export function emitOccupationUpdated({
  occupation,
  name,
  resistance,
  coverage: c,
  tribute,
  alert = null,
  to,
}: {
  occupation: Occupation
  name: string | null
  resistance: number
  /** `null` when not recomputed (a tribute notice). */
  coverage: number | null
  tribute: TributeStock
  alert?: OccupationAlert | null
  to?: string[]
}): void {
  const recipients = to ?? [
    occupation.owner_player_id,
    occupation.occupier_player_id,
  ]
  Factory.afterCommit(() => {
    for (const player_id of recipients) {
      Factory.getEventBus().emit(AppEvent.OccupationUpdated, {
        player_id,
        occupation: summaryOf(occupation, name),
        resistance,
        coverage: c,
        tribute,
        alert,
      })
    }
  })
}

export function emitOccupationStarted({
  occupation,
  name,
  audience,
  report_ids,
}: {
  occupation: Occupation
  name: string | null
  audience: string[]
  report_ids: Record<string, string>
}): void {
  Factory.afterCommit(() => {
    for (const player_id of audience) {
      Factory.getEventBus().emit(AppEvent.OccupationStarted, {
        player_id,
        occupation: summaryOf(occupation, name),
        report_id: report_ids[player_id] ?? null,
      })
    }
  })
}

export function emitOccupationEnded({
  occupation,
  name,
  reason,
  audience,
  report_ids,
}: {
  occupation: Occupation
  name: string | null
  reason: OccupationEndReason
  audience: string[]
  report_ids: Record<string, string>
}): void {
  Factory.afterCommit(() => {
    for (const player_id of audience) {
      Factory.getEventBus().emit(AppEvent.OccupationEnded, {
        player_id,
        occupation: summaryOf(occupation, name),
        reason,
        report_id: report_ids[player_id] ?? null,
      })
    }
  })
}

/**
 * The garrison as a defender side (slice 070 §5.4, a third faction attacking): the occupier's rows (stacks without
 * `player_id`), the allies' stacks tagged with their owner and each ally's Arsenal and `always` relic multipliers,
 * and the occupation's strategy.
 */
export async function occupationGarrison(occupation_id: string): Promise<{
  occupier_rows: TroopEntity[]
  ally_stacks: { code: TroopEntity['code'], count: number, player_id: string }[]
  owner_modifiers: Record<string, CombatModifiers> | undefined
  combat_strategy: CombatStrategy
}> {
  const occupation = await Factory.getRepository().occupation.findById(occupation_id)
  if (!occupation) {
    throw new Error(OccupationError.NOT_FOUND)
  }
  const { garrison } = await occupationTroops(occupation)
  const occupier_rows = garrison.filter(row => row.player_id === occupation.occupier_player_id)
  const allies = garrison.filter(row => row.player_id !== occupation.occupier_player_id)
  const counts = new Map<string, { code: TroopEntity['code'], count: number, player_id: string }>()
  for (const row of allies) {
    const entry = counts.get(`${row.player_id}:${row.code}`) ?? {
      code: row.code,
      count: 0,
      player_id: row.player_id,
    }
    entry.count += row.count
    counts.set(`${row.player_id}:${row.code}`, entry)
  }
  const ally_ids = [ ...new Set(allies.map(row => row.player_id)) ]
  const modifiers = await Promise.all(ally_ids.map(async (player_id) => {
    const [
      arsenal,
      relics,
    ] = await Promise.all([
      AppService.getCombatModifiers({ player_id }),
      AppService.getRelicEffects({ player_id }),
    ])
    const always = RelicModifiers.alwaysCombat(relics)
    return {
      ...arsenal,
      attack: arsenal.attack * always.attack,
      life: arsenal.life * always.life,
    }
  }))
  return {
    occupier_rows,
    ally_stacks: [ ...counts.values() ],
    owner_modifiers: ally_ids.length > 0
      ? Object.fromEntries(ally_ids.map((player_id, index) => [
        player_id,
        modifiers[index],
      ]))
      : undefined,
    combat_strategy: occupation.combat_strategy,
  }
}
