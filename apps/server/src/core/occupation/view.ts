/** What the reads send about occupations (slice 070 §10). Relative imports only: re-exported by the API client. */
import type { MilitiaView } from '../city/militia'
import type { CombatStrategy } from '../combat/value/combat-strategy'
import type { FactionCode } from '../faction/constant/code'
import type { TroopCode } from '../troop/constant/code'
import type { Coordinates } from '../world/value/coordinates'
import type {
  OccupationLocationKind,
  OccupationPolicy,
  TributeStock,
} from './constant'

/** How the viewer stands toward an occupation. */
export type OccupationViewerRole = 'occupier' | 'owner' | 'ally'

/** One occupation as its occupier, its owner or one of their allies sees it. */
export interface OccupationView {
  id: string
  role: OccupationViewerRole
  location: { kind: OccupationLocationKind, id: string, name: string | null }
  coordinates: Coordinates
  owner: { id: string, name: string, faction_code: FactionCode }
  occupier: { id: string, name: string, faction_code: FactionCode }
  started_at: number
  /** 0–100, as of now. */
  resistance: number
  growth_per_hour: number
  coverage: number
  garrison_power: number
  required_power: number
  /** Combat units sabotage takes per hour at the current resistance. */
  sabotage_per_hour: number
  sabotage_rate_per_hour: number
  policy: OccupationPolicy
  combat_strategy: CombatStrategy
  tribute: TributeStock
  tribute_cap: TributeStock
  tribute_hauled: number
  revolt_cooldown_until: number | null
  militia: MilitiaView
  /** The garrison's stacks: the occupier's and their allies' (`player_id`). */
  garrison: { code: TroopCode, count: number, player_id: string }[]
  /** Owner only: the hidden combat units and the insurgent side's power (boosted militia + hidden units). */
  hidden: { code: TroopCode, count: number }[] | null
  insurgent_power: number | null
  /** The boosted militia a revolt would field now (owner only). */
  insurgent_militia: number | null
}

/** The occupation block of a city or outpost read: militia, the occupation (if any) and the répit. */
export interface PlaceOccupationView {
  militia: MilitiaView
  occupation: OccupationView | null
  occupation_immune_until: number | null
}
