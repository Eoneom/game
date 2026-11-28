import type { FactionCode } from '#core/faction/constant/code'
import type {
  ChainId,
  RelicCode,
} from '#core/journal/constant/arc'
import type { SiteTypeCode } from '#core/site/constant/type'
import type { TroopRole } from '#core/troop/constant/role'
import type { Resource } from '#shared/resource'

/**
 * Data format of the relics (slice 050 « Powers »), written by slice 051 §5. Every text is French. Durations and
 * cooldowns are game seconds, scaled by `GAME_TIME_SCALE` when used.
 */

export type RelicResource = 'plastic' | 'mushroom' | 'plasma' | 'water'

/** `city`: the holding city only; `player`: every city and movement of the holder. */
export type RelicScope = 'city' | 'player'

/** The effect vocabulary of slice 050 « Effect vocabulary and hooks ». */
export type RelicEffect =
  | { kind: 'production_multiplier', resource: RelicResource, value: number, scope: RelicScope }
  | { kind: 'energy_consumption_multiplier', value: number }
  | { kind: 'combat_attack_multiplier', value: number, when: 'attacking_from_city' | 'defending_city' | 'always' }
  | { kind: 'combat_life_multiplier', value: number, when: 'attacking_from_city' | 'defending_city' | 'always' }
  | { kind: 'defense_life_multiplier', value: number }
  | { kind: 'movement_speed_multiplier', value: number, applies: 'all' | 'combat' | 'non_combat', from: RelicScope }
  | { kind: 'carrier_capacity_multiplier', value: number }
  | { kind: 'detection_bonus', levels: number }
  | { kind: 'conceal_outgoing_attacks' }
  | { kind: 'loot_shelter_multiplier', value: number }
  | { kind: 'theft_chance_delta', value: number }
  | { kind: 'expedition_reward_multiplier', value: number }
  | { kind: 'system_aggression', faction: FactionCode, score: number }
  | { kind: 'grant_resources', resource: RelicResource, production_hours: number }
  | { kind: 'troop_toll', ratio: number, roles?: TroopRole[] }
  | { kind: 'reveal_area', radius: number }
  | { kind: 'spawn_sites', type: SiteTypeCode, count: number, radius: number }
  | { kind: 'awaken_relic', relic: RelicCode }
  | { kind: 'trigger_world_event', code: string }

export type RelicPowerKind = 'passive' | 'active' | 'world'

export type RelicWorldTrigger = 'on_activate' | 'on_acquire' | { held_for_s: number }

export interface RelicPowerDefinition {
  /** `compass.corridor` */
  id: string
  kind: RelicPowerKind
  /** « Couloir de vent » */
  name: string
  /** Shown once revealed. */
  description: string
  /** Shown while hidden: a quote from a fragment of the chain. */
  hint?: string
  hidden: boolean
  /** Passive: permanent; active: for `duration_s` or instant; world: once on its trigger. */
  effects: RelicEffect[]
  /** The cost of a passive (or the instant toll of an active), always listed next to it. */
  drawbacks?: RelicEffect[]
  active?: { cost?: Partial<Resource>, duration_s?: number, cooldown_s: number, target: 'none' | 'cell' }
  world?: { trigger: RelicWorldTrigger, cooldown_s?: number, announce?: string }
}

export interface RelicDefinition {
  code: RelicCode
  /** « La Boussole-Mère » */
  name: string
  /** Short lore paragraph. */
  flavour: string
  faction_flavour: FactionCode | null
  acquisition: 'rebuild' | 'excavate'
  chain: ChainId
  starts_dormant: boolean
  rebuild?: { cost: Resource, duration_s: number }
  /** 2–4 powers, in study order. */
  powers: RelicPowerDefinition[]
}
