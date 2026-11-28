import type {
  RelicEffect,
  RelicPowerKind,
} from '#content/relics/schema'
import type { RelicCode } from '#core/journal/constant/arc'
import type { Coordinates } from '#core/world/value/coordinates'
import type { Resource } from '#shared/resource'

/** Slice 050. Times in ms. */
export type RelicCopyState = 'unclaimed' | 'reserved' | 'held' | 'in_transit'

export type RelicAcquiredVia = 'rebuild' | 'excavation' | 'theft' | 'admin'

/** One of the 3 copies of a relic in the world (`relic_copy`). */
export interface RelicCopyRecord {
  id: string
  relic_code: RelicCode
  copy_index: number
  state: RelicCopyState
  dormant: boolean
  player_id: string | null
  /** Holding city (`held`), rebuild city (`reserved`); `null` otherwise. */
  city_id: string | null
  acquired_at: number | null
  acquired_via: RelicAcquiredVia | null
  /** End of each power's cooldown, by power id (kept on theft, cleared on dispersal). */
  cooldowns: Record<string, number>
  last_transfer_at: number | null
  rebuild_finishes_at: number | null
  /** What a cancelled rebuild refunds. */
  rebuild_cost: Resource | null
  transit_from_city_id: string | null
  transit_to_city_id: string | null
  transit_arrive_at: number | null
}

/** A power running for a duration (`relic_effect`); hooks read rows with `ends_at > now`. */
export interface RelicEffectRecord {
  id: string
  copy_id: string
  power_id: string
  player_id: string
  city_id: string
  target: Coordinates | null
  started_at: number
  ends_at: number
}

export type RelicStudyKind = 'study' | 'awaken'

/** A study or awakening in a Reliquaire (`relic_study`), one per city. */
export interface RelicStudyRecord {
  id: string
  copy_id: string
  city_id: string
  player_id: string
  kind: RelicStudyKind
  cost: Resource
  started_at: number
  finishes_at: number
}

export type RelicKnowledgeSource = 'study' | 'use' | 'trigger' | 'admin'

/** A hidden power the player has revealed, kept forever (`relic_knowledge`). */
export interface RelicKnowledgeRecord {
  player_id: string
  relic_code: RelicCode
  power_id: string
  revealed_at: number
  source: RelicKnowledgeSource
}

/**
 * One effect applying to a player right now: a passive (or its drawback) of an awake held copy, or a live active
 * effect row. Hooks fold these with `core/relic/modifiers.ts`.
 */
export interface ActiveRelicEffect {
  relic_code: RelicCode
  power_id: string
  power_kind: RelicPowerKind
  copy_id: string
  /** The holding city (the city of the effect row for actives). */
  city_id: string
  /** The holder knows this power (not hidden, or revealed). */
  revealed: boolean
  source: 'passive' | 'drawback' | 'active'
  effect: RelicEffect
}

/** One relic line of a battle report outcome (slice 050 « Theft on capture »). */
export interface ReportBattleRelic {
  code: RelicCode
  name: string
  result: 'stolen' | 'evacuated' | 'dispersed'
  p_theft: number
  roll: number
}
