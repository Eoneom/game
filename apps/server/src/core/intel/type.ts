import { BuildingCode } from '#core/building/constant/code'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { DefenseCode } from '#core/defense/constant/code'
import { FactionCode } from '#core/faction/constant/code'
import { OutpostType } from '#core/outpost/constant/type'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import { Coordinates } from '#core/world/value/coordinates'
import { Resource } from '#shared/resource'
import { Wreckage } from '#core/wreckage/type'
import type { CellImprovement } from '#core/terraform/type'

/** A place a spy or an attack aims at: every battle target but a movement met in the field (slice 068). */
type LocationTargetKind = Exclude<BattleTargetKind, BattleTargetKind.MOVEMENT>

/** Spied location. `kind` and owner fields are `null` when the target vanished before arrival. */
export type SpyTarget = {
  /** Never `movement` (slice 068): only a place is spied. */
  kind: LocationTargetKind | null
  id: string | null
  /** City name; outposts and field stacks have none. */
  name: string | null
  owner_name: string | null
  faction_code: FactionCode | null
  coordinates: Coordinates
}

/** Intel snapshot taken at arrival; each field is present only when the tier and target kind reveal it. */
export type SpyIntel = {
  troops?: { code: TroopCode; count: number }[]
  defenses?: { code: DefenseCode; count: number }[]
  default_strategy?: CombatStrategy
  resources?: Resource
  buildings?: { code: BuildingCode; level: number }[]
  technologies?: { code: TechnologyCode; level: number }[]
  outpost_type?: OutpostType
  /** Slice 070: the place's current militia (a city or a permanent outpost). */
  militia?: number
  /** Slice 070: the owner's combat units hidden in an occupied place (not part of the garrison). */
  hidden_troops?: { code: TroopCode; count: number }[]
}

/** `spy` report metadata (spy owner). */
export type ReportSpyMetadata = SpyIntel & {
  success: boolean
  /** The mission ended without a roll: the target vanished or changed to a same-faction owner. */
  aborted: boolean
  roll: number | null
  p_success: number | null
  /** `max(1, gap)` on success, 0 otherwise. */
  tier: number
  target: SpyTarget
  scouts_lost: number
  /** Success only, any tier: the cell's wreckage at arrival, zeros when none (slice 048); older reports lack it. */
  wreckage?: Wreckage
  /** Tier ≥ 3 on a city: the relics held there at arrival (slice 050); reserved and in-transit copies are not listed. */
  relics?: { code: string, name: string }[]
  /** Success on a city or outpost whose cell was terraformed: its bonus per resource (slice 060). */
  improvement?: CellImprovement
}

/** `spy_detected` report metadata (target owner). */
export type ReportSpyDetectedMetadata = {
  spy_owner: {
    /** The spy's owner (slice 054 profile link); always read from `report_spy.spy_player_id`. */
    id: string
    name: string
    faction_code: FactionCode
  }
  target: SpyTarget
  scouts_destroyed: number
}

/** Strength estimate of a spied location (slice 044). */
export type SpyStrengthEstimate = {
  attack: number
  life: number
  troop_count: number
  defenses_known: boolean
}

/** Which intel fields a spy report reveals. */
export type SpyIntelScope = Record<keyof SpyIntel, boolean>

/** Incoming attack before detection filtering. */
export type IncomingAttack = {
  id: string
  target: {
    kind: LocationTargetKind
    id: string | null
    name: string | null
    coordinates: Coordinates
  }
  arrive_at: number
  /** Attacker's departure cell and time (slice 044). */
  origin: Coordinates
  /** Turn points of the route (slice 055), revealed with the origin. */
  path?: [number, number][]
  departure_at: number
  attacker: {
    name: string
    faction_code: FactionCode
  }
  troops: { code: TroopCode; count: number }[]
  /** Horde movement of a world event (slice 053), with its wave. */
  world_event_id?: string | null
  horde_wave?: { wave: number, wave_count: number } | null
}

/** Incoming attack as the defender sees it at its live `detection` level. */
export type IncomingAttackView = {
  id: string
  target: IncomingAttack['target']
  arrive_at: number
  origin?: Coordinates
  /** Turn points of the route (slice 055), revealed with the origin. */
  path?: [number, number][]
  departure_at?: number
  attacker?: IncomingAttack['attacker']
  unit_count?: number
  troops?: IncomingAttack['troops']
  /** Always shown: a horde is announced to everyone (slice 053). */
  world_event_id: string | null
  horde_wave: { wave: number, wave_count: number } | null
  /** `interception`: troops sent to meet one of the viewer's movements on the field (slice 068); `attack` otherwise. */
  kind?: 'attack' | 'interception'
  /** The viewer's movement an interception hunts (slice 068). */
  target_movement_id?: string | null
}
