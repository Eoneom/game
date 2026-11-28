import type { CombatStrategy } from '#core/combat/value/combat-strategy'
import type { Stance } from '#core/expedition/constant/stance'
import type { FactionCode } from '#core/faction/constant/code'
import type {
  ArcId,
  ChainId,
  LoreArcId,
  RelicCode,
} from '#core/journal/constant/arc'
import type { SiteTypeCode } from '#core/site/constant/type'
import type { TroopCode } from '#core/troop/constant/code'
import type { TroopRole } from '#core/troop/constant/role'
import type { Feature } from '#core/world/value/feature'
import type { Terrain } from '#core/world/value/terrain'

/**
 * Data format of the exploration content (slice 049 « Content data format »), written by slice 051. Every text is
 * French; numbers are tier-1 values before the site tier multipliers.
 */

/** `[min, max]`, integers, `min ≤ max`. */
export type Range = readonly [number, number]

export type Condition =
  | { kind: 'faction', in: FactionCode[] }
  | { kind: 'fragment_owned', id: string }
  | { kind: 'fragment_count', arc: ArcId, min: number }
  | { kind: 'chain_step', chain: ChainId, min: number }
  /** On the troop profile stored at arrival. */
  | { kind: 'troops_role', role: TroopRole, min: number }
  /** On the troop profile stored at arrival. */
  | { kind: 'combat_attack', min: number }

export type AnchorDirection = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'

/** Where a private site of a chain appears, relative to the site where the revealing fragment was found. */
export interface AnchorRule {
  distance: Range
  /** Terrains accepted for the site (slice 055); always a passable cell. */
  terrain?: Terrain[]
  direction?: AnchorDirection
}

export type ResourcesEffect = {
  kind: 'resources'
  plastic?: Range
  mushroom?: Range
  plasma?: Range
  water?: Range
}

export type FragmentEffect =
  | { kind: 'fragment', id: string }
  | { kind: 'fragment', lore: LoreArcId }
  | { kind: 'fragment', chain_start: 'any' | ChainId }

export type SkirmishEffect = {
  kind: 'skirmish'
  guardians: { code: TroopCode, count: number }[]
  strategy?: CombatStrategy
  on_win: Effect[]
  on_loss: Effect[]
}

export type Effect =
  | ResourcesEffect
  | FragmentEffect
  | { kind: 'reveal_site', chain: ChainId, step: number, anchor: AnchorRule }
  | { kind: 'troop_loss', ratio: number, roles?: TroopRole[] }
  | SkirmishEffect
  | { kind: 'recruits', role: TroopRole, count: Range }
  | { kind: 'deplete_site' }
  | { kind: 'reveal_area', radius: number }
  | { kind: 'delay', minutes: number }
  | { kind: 'relic_dig', relic: RelicCode }
  | { kind: 'nothing' }

export interface OutcomeDefinition {
  id: string
  weight: number
  /** Shown in the report and in the dialog result. */
  text: string
  effects: Effect[]
}

export interface ChoiceDefinition {
  /** Unique within the event; `auto` for the implicit choice of a trouvaille. */
  id: string
  stance: Stance
  /** « Forcer la porte blindée » */
  label: string
  /** « Risqué, mais le stock est peut-être intact » */
  hint?: string
  /** Unmet → shown disabled with `requirement_text`. */
  requires?: Condition[]
  requirement_text?: string
  outcomes: OutcomeDefinition[]
}

export interface SiteEventDefinition {
  /** `evt.bunker.01` */
  id: string
  site_type: SiteTypeCode | 'trouvaille' | 'trace' | 'dig'
  /** « La porte qui respire » */
  title: string
  /** The scene, present tense. */
  text: string
  /** Draw weight among the type's events. */
  weight: number
  conditions?: Condition[]
  /** 2–3 for site events; exactly one implicit choice (`id: 'auto'`) for trouvailles. */
  choices: ChoiceDefinition[]
}

export interface FragmentDefinition {
  /** `frag.before.3`, `frag.ostrel_prism.2` */
  id: string
  arc: ArcId
  /** Display order in the arc. */
  order: number
  title: string
  /** « Journal de bord, Dr I. Varga, An −14 » — the kind of document. */
  source: string
  /** May contain `{x}` `{y}` `{direction}` `{distance}` in chain fragments that reveal a site. */
  text: string
  /** For lore fragments drawn at random. */
  conditions?: Condition[]
  /** A hidden relic power this fragment hints at (slice 050). */
  relic_hint?: RelicCode
}

export interface ChainStepDefinition {
  /** 1-based; step 1 has no site (its fragment comes from `chain_start`). */
  step: number
  fragment_id: string
  /** The site revealed BY this step's fragment, for step + 1 (absent on the last rebuild step). */
  site_type?: 'trace' | 'dig'
  /** Name of the site revealed by this step's fragment, « Château d'eau effondré ». */
  site_name?: string
  /** Where that site appears; required with `site_type`. */
  anchor?: AnchorRule
  /** The authored event at the site revealed by the previous step (steps ≥ 2). */
  event?: SiteEventDefinition
}

export interface ChainDefinition {
  id: ChainId
  relic: RelicCode
  acquisition: 'rebuild' | 'excavate'
  /** « La Boussole-Mère » */
  title: string
  faction_flavour: FactionCode | null
  steps: ChainStepDefinition[]
  /** Excavation chains only (contains `relic_dig`). */
  dig_event?: SiteEventDefinition
}

/**
 * Terrain rule of a public site type (slice 055 §9). Sites always stand on a passable cell; `match` accepts a cell
 * whose terrain is listed, or that carries one of the features, or (`lake_shore`) that touches a lake.
 */
export type SiteTerrainRule =
  | { kind: 'any' }
  | { kind: 'match', terrains: Terrain[], features?: Feature[], lake_shore?: boolean }

export interface SiteTypeDefinition {
  code: SiteTypeCode
  /** « Bunker effondré » */
  name: string
  /** One line shown in the map drawer. */
  description: string
  terrain: SiteTerrainRule
  visits: number
  /** Tier draw weights for tiers 1 / 2 / 3. */
  tier_weights: readonly [number, number, number]
  /** Type draw weight when spawning. */
  spawn_weight: number
}

/** World Journal entries unlocked by story world events (slice 053), `frag.world.<n>`. */
export interface WorldEntryDefinition {
  id: string
  order: number
  title: string
  source: string
  text: string
}
