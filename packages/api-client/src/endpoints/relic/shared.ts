import type { RelicCode } from '@server-core/journal/constant/arc'
import type {
  RelicCopyView,
  RelicView,
} from '@server-core/relic/view'
import { GenericResponse } from '../../response'
import { Coordinates } from '../shared/coordinates'
import { Resource } from '../shared/resource'

export type { RelicCode }

/** The relic read models live in the server core (slice 073). */
export type {
  RelicAcquiredVia,
  RelicCatalogueEntry,
  RelicCityView,
  RelicCopyState,
  RelicCopyView,
  RelicPowerKind,
  RelicPowerView,
} from '@server-core/relic/view'

export type RelicDataResponse = RelicView

export type RelicResponse = GenericResponse<RelicDataResponse>

export interface RelicRebuildRequest {
  city_id: string
  relic_code: RelicCode
}

export interface RelicActivateRequest {
  power_id: string
  target?: Coordinates
}

export interface RelicStudyRequest {
  kind: 'study' | 'awaken'
}

export interface RelicTransferRequest {
  city_id: string
}

/** What an activation did (instant effects). */
export interface RelicActivationOutcome {
  power_id: string
  revealed: boolean
  ends_at: number | null
  revealed_cells: number
  revealed_area: { center: Coordinates, radius: number } | null
  sites_spawned: number
  copies_awakened: number
  resources: Partial<Resource>
  troops_lost: { code: string, count: number }[]
}

export type RelicCopyResponse = GenericResponse<RelicCopyView | null>

export type RelicActivateResponse = GenericResponse<{ copy: RelicCopyView, outcome: RelicActivationOutcome }>
