import type { FactionCode } from '../../faction/constant/code'

export interface ReportMapSite {
  site_id: string
  type: string
  name: string
  x: number
  y: number
}

export interface ReportMapContact {
  player_id: string
  name: string
  faction_code: FactionCode
  kind: 'city' | 'outpost'
  x: number
  y: number
}

/** What an explore arrival mapped (slice 064 §10), before the stay-or-return outcome is known. */
export interface ArrivalMap {
  cells_revealed: number
  path_cells: number
  radius: number
  sites_found: ReportMapSite[]
  contacts: ReportMapContact[]
}

/** The map block of an `exploration` or `expedition` report (`report_exploration`). */
export type ReportMap = ArrivalMap & {
  outcome: 'reconnaissance' | 'return'
}
