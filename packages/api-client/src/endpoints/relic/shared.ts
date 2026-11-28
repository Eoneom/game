import type { FactionCode } from '@server-core/faction/constant/code'
import type { ChainId, RelicCode } from '@server-core/journal/constant/arc'
import { GenericResponse } from '../../response'
import { Coordinates } from '../shared/coordinates'
import { Resource } from '../shared/resource'

export type { RelicCode }

export type RelicPowerKind = 'passive' | 'active' | 'world'

/** One power of a relic as the viewer knows it (slice 050): hidden and unrevealed → « ??? » with its hint. */
export interface RelicPowerView {
  id: string
  kind: RelicPowerKind
  /** `false`: name and description are `null`, the hint is shown. */
  revealed: boolean
  name: string | null
  description: string | null
  hint: string | null
  /** « +25 % plasma dans la ville » (French, server-formatted); empty while unrevealed. */
  effects_text: string[]
  drawbacks_text: string[]
  /** Actives (also while unrevealed: using a hidden active reveals it). */
  active: { cost: Partial<Resource>, duration_s: number | null, cooldown_s: number, target: 'none' | 'cell' } | null
  /** World powers: `on_activate` ones are activated like actives. */
  world: { trigger: 'on_activate' | 'on_acquire' | 'held_for', held_for_s: number | null, cooldown_s: number | null } | null
}

export type RelicCopyState = 'held' | 'reserved' | 'in_transit'

export type RelicAcquiredVia = 'rebuild' | 'excavation' | 'theft' | 'admin'

/** One of the viewer's copies. Durations are scaled game milliseconds. */
export interface RelicCopyView {
  id: string
  relic_code: RelicCode
  relic_name: string
  copy_index: number
  state: RelicCopyState
  dormant: boolean
  /** The holding or rebuilding city; for a copy in transit, its destination. */
  city: { id: string, name: string, coordinates: Coordinates }
  acquired_at: number | null
  acquired_via: RelicAcquiredVia | null
  /** The latest running cooldown end (any power), `null` when none. */
  cooldown_until: number | null
  /** Cooldown end per power id (only those still running). */
  cooldowns: Record<string, number>
  transfer_available_at: number | null
  transit: { from_city_id: string | null, to_city_id: string, arrive_at: number } | null
  rebuild_finishes_at: number | null
  active_effects: { power_id: string, ends_at: number, target: Coordinates | null }[]
  study: { finishes_at: number, kind: 'study' | 'awaken' } | null
  powers: RelicPowerView[]
}

export interface RelicCatalogueEntry {
  code: RelicCode
  name: string
  flavour: string
  faction_flavour: FactionCode | null
  acquisition: 'rebuild' | 'excavate'
  chain: { id: ChainId, title: string, status: 'not_started' | 'in_progress' | 'completed', step: number, total: number }
  /** Unclaimed copies in the world (0–3). */
  copies_available: number
  copies_total: number
  starts_dormant: boolean
  powers: RelicPowerView[]
  /** `blocked_reason`: a `relic:*` error code, `null` when the viewer may start a rebuild (with a Reliquaire ≥ 3). */
  rebuild: { cost: Resource, duration_s: number, available: boolean, blocked_reason: string | null } | null
}

/** The viewer's cities with their Reliquaire (transfer targets, panels). */
export interface RelicCityView {
  id: string
  name: string
  coordinates: Coordinates
  reliquary_level: number
  /** Theft protection of that level (0.08 per level). */
  theft_protection: number
}

export interface RelicDataResponse {
  copies: RelicCopyView[]
  /** Relics the viewer knows of: chain started, held now or before, or seen in a spy report. */
  catalogue: RelicCatalogueEntry[]
  limits: { held: number, max: number }
  cities: RelicCityView[]
  /** Costs and Reliquaire levels of studies and awakenings. */
  rules: {
    study_cost: Resource
    awaken_cost: Resource
    study_level: number
    rebuild_level: number
    awaken_level: number
    /** Scaled ms of an awakening. */
    awaken_duration_ms: number
    /** Scaled ms of a study per Reliquaire level (index = level). */
    study_duration_ms: number[]
    transfer_cooldown_ms: number
  }
}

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
