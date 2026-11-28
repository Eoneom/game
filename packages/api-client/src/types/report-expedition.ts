import type { TroopCode } from '@server-core/troop/constant/code'
import type { SiteKind } from '@server-core/site/constant/type'
import type { Stance } from '@server-core/expedition/constant/stance'
import { Coordinates } from '../endpoints/shared/coordinates'
import { Resource } from '../endpoints/shared/resource'

type TroopLine = { code: TroopCode; count: number }

/** One round of a guardian skirmish (same numbers as battle rounds, slice 024). */
export type ReportExpeditionRound = {
  round: number
  attacker_attack_pool: number
  defender_attack_pool: number
  attacker_life_pool: number
  defender_life_pool: number
  attacker_losses: TroopLine[]
  defender_losses: TroopLine[]
}

/** `expedition` report details (slice 049): one per resolved site event or trouvaille. */
export type ReportExpeditionMetadata = {
  /** `null` for trouvailles. */
  site: { kind: SiteKind; type: string; name: string; tier: 1 | 2 | 3 | null; coordinates: Coordinates } | null
  /** `null` when no event was played (site gone, already searched, terrain changed). */
  event: { id: string; title: string; text: string } | null
  /** `null` for trouvailles. */
  choice: { id: string; stance: Stance; label: string; by: 'player' | 'timeout' } | null
  outcome: { id: string | null; text: string }
  resources_found: Resource
  resources_left_behind: Resource
  losses: TroopLine[]
  recruits: TroopLine[]
  fragments: { id: string; title: string; arc: string }[]
  /** Documents already known (or none left), turned into water. */
  duplicate_fragments: number
  revealed_site: { id: string; name: string; coordinates: Coordinates } | null
  skirmish: { winner: 'attacker' | 'defender' | 'draw'; guardians: TroopLine[]; round_summaries: ReportExpeditionRound[] } | null
  relic: { code: string; name: string; result: 'claimed' | 'none_left' | 'blocked' } | null
  wreckage_seen: { plastic: number; mushroom: number; plasma: number } | null
  coefficients_revealed: boolean
  revealed_cells: number
  delay_minutes: number
  site_depleted: boolean
  return_movement_id: string | null
  note: string | null
}
