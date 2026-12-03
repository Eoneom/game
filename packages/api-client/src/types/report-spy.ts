import { BuildingCode } from '@server-core/building/constant/code'
import { CombatStrategy } from '@server-core/combat/value/combat-strategy'
import { DefenseCode } from '@server-core/defense/constant/code'
import { FactionCode } from '@server-core/faction/constant/code'
import { OutpostType } from '@server-core/outpost/constant/type'
import { TechnologyCode } from '@server-core/technology/constant/code'
import { TroopCode } from '@server-core/troop/constant/code'
import { Coordinates } from '../endpoints/shared/coordinates'
import { Resource } from '../endpoints/shared/resource'

/** Spied location (slice 030); `kind` and owner fields are null when the target vanished before arrival. */
export type ReportSpyTarget = {
  kind: 'field' | 'city' | 'outpost' | null
  id: string | null
  /** City name; outposts and field stacks have none. */
  name: string | null
  owner_name: string | null
  faction_code: FactionCode | null
  coordinates: Coordinates
}

/** `spy` report (spy owner). Intel fields are present only when the tier and target kind reveal them. */
export type ReportSpyMetadata = {
  success: boolean
  /** No roll: the target vanished or changed to a same-faction owner; the scouts came back. */
  aborted: boolean
  roll: number | null
  p_success: number | null
  /** `max(1, espionage − target detection)` on success, 0 otherwise. */
  tier: number
  target: ReportSpyTarget
  scouts_lost: number
  troops?: { code: TroopCode; count: number }[]
  defenses?: { code: DefenseCode; count: number }[]
  default_strategy?: CombatStrategy
  resources?: Resource
  buildings?: { code: BuildingCode; level: number }[]
  technologies?: { code: TechnologyCode; level: number }[]
  outpost_type?: OutpostType
  /** Success only, any tier: the cell's wreckage at arrival, zeros when none (slice 048); older reports lack it. */
  wreckage?: { plastic: number; mushroom: number; plasma: number }
  /** Tier ≥ 3 on a city: the relics held there at arrival (slice 050). */
  relics?: { code: string; name: string }[]
  /** Success on a terraformed city or outpost cell: bonus per resource (slice 060). */
  improvement?: { plastic: number; mushroom: number; water: number; solar: number }
  /** Slice 070: the place's militia at arrival (a city or a permanent outpost). */
  militia?: number
  /** Slice 070: the owner's combat units hidden in an occupied place. */
  hidden_troops?: { code: TroopCode; count: number }[]
}

/** `spy_detected` report (target owner). */
export type ReportSpyDetectedMetadata = {
  spy_owner: {
    /** The spy's owner, for the profile link (slice 054). */
    id: string
    name: string
    faction_code: FactionCode
  }
  target: ReportSpyTarget
  scouts_destroyed: number
}
