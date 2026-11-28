import type { BattleRoundSummary } from '#core/combat/type/battle-stack'
import type { ChoiceBy } from '#core/expedition/record'
import type { Stance } from '#core/expedition/constant/stance'
import type { RelicDigResult } from '#core/expedition/type'
import type { SiteSnapshot } from '#core/site/type'
import type { TroopCount } from '#core/troop/type'
import type { Coordinates } from '#core/world/value/coordinates'
import type { Resource } from '#shared/resource'

/** `report_expedition.metadata_json` (slice 049): one per resolved site event or trouvaille. */
export interface ReportExpeditionMetadata {
  /** `null` for trouvailles and plain explores (no site). */
  site: Omit<SiteSnapshot, 'chain_id' | 'chain_step'> | null
  /** `null` when no event was played (the site vanished, or the player already searched it). */
  event: { id: string, title: string, text: string } | null
  /** `null` for trouvailles. */
  choice: { id: string, stance: Stance, label: string, by: ChoiceBy } | null
  outcome: { id: string | null, text: string }
  resources_found: Resource
  resources_left_behind: Resource
  losses: TroopCount[]
  recruits: TroopCount[]
  fragments: { id: string, title: string, arc: string }[]
  /** Fragments already owned (or none left), converted to water. */
  duplicate_fragments: number
  revealed_site: { id: string, name: string, coordinates: Coordinates } | null
  skirmish: { winner: 'attacker' | 'defender' | 'draw', guardians: TroopCount[], round_summaries: BattleRoundSummary[] } | null
  relic: { code: string, name: string, result: RelicDigResult } | null
  /** Wreckage seen on the destination cell (slice 048). */
  wreckage_seen: { plastic: number, mushroom: number, plasma: number } | null
  coefficients_revealed: boolean
  /** Cells revealed around the site by `reveal_area`. */
  revealed_cells: number
  /** Minutes the troops stayed before heading home. */
  delay_minutes: number
  site_depleted: boolean
  /** The troops' trip home; `null` when every unit died. */
  return_movement_id: string | null
  /** « Le site a été vidé avant votre arrivée. », « Vous avez déjà fouillé ce site. », « Le terrain a changé… » */
  note: string | null
}
