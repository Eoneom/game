import type { CombatStrategy } from '#core/combat/value/combat-strategy'
import type {
  ChainId, LoreArcId, RelicCode
} from '#core/journal/constant/arc'
import type { TroopCode } from '#core/troop/constant/code'
import type { TroopRole } from '#core/troop/constant/role'
import type {
  ChoiceDefinition,
  Condition,
  Effect,
  OutcomeDefinition,
  Range,
  ResourcesEffect,
} from '#content/exploration/schema'

/** Small builders that keep the authored event files readable (slice 051). */

const LEAVE_TEXT = 'Vos troupes rebroussent chemin.'

export const range = (min: number, max: number = min): Range => [
  min,
  max,
]

export const outcome = (id: string, weight: number, text: string, ...effects: Effect[]): OutcomeDefinition => ({
  id,
  weight,
  text,
  effects: effects.length > 0 ? effects : [ { kind: 'nothing' } ],
})

/** The « Se retirer » choice: always available, always safe. */
export const leave = (label: string, text: string = LEAVE_TEXT): ChoiceDefinition => ({
  id: 'leave',
  stance: 'leave',
  label,
  outcomes: [ outcome('back', 1, text) ],
})

export const resources = (amounts: Omit<ResourcesEffect, 'kind'>): ResourcesEffect => ({
  kind: 'resources',
  ...amounts,
})

export const lore = (arc: LoreArcId): Effect => ({
  kind: 'fragment',
  lore: arc,
})

export const chainStart = (chain: 'any' | ChainId = 'any'): Effect => ({
  kind: 'fragment',
  chain_start: chain,
})

export const loss = (ratio: number, roles?: TroopRole[]): Effect => roles
  ? {
    kind: 'troop_loss',
    ratio,
    roles,
  }
  : {
    kind: 'troop_loss',
    ratio,
  }

export const delay = (minutes: number): Effect => ({
  kind: 'delay',
  minutes,
})

export const recruits = (role: TroopRole, min: number, max: number): Effect => ({
  kind: 'recruits',
  role,
  count: range(min, max),
})

export const revealArea = (radius: number): Effect => ({
  kind: 'reveal_area',
  radius,
})

export const depleteSite = (): Effect => ({ kind: 'deplete_site' })

export const guardian = (code: TroopCode, count: number): { code: TroopCode, count: number } => ({
  code,
  count,
})

export const skirmish = ({
  guardians,
  strategy,
  on_win,
  on_loss = [ { kind: 'nothing' } ],
}: {
  guardians: { code: TroopCode, count: number }[]
  strategy?: CombatStrategy
  on_win: Effect[]
  on_loss?: Effect[]
}): Effect => strategy
  ? {
    kind: 'skirmish',
    guardians,
    strategy,
    on_win,
    on_loss,
  }
  : {
    kind: 'skirmish',
    guardians,
    on_win,
    on_loss,
  }

export const needsRole = (role: TroopRole, min: number): Condition => ({
  kind: 'troops_role',
  role,
  min,
})

export const needsFragments = (arc: LoreArcId, min: number): Condition => ({
  kind: 'fragment_count',
  arc,
  min,
})

/** A named fragment: a chain step's own fragment in trace and dig events (slice 051 §6). */
export const fragment = (id: string): Effect => ({
  kind: 'fragment',
  id,
})

/** The relic claim of a dig event (slice 050 « Excavation »). */
export const relicDig = (relic: RelicCode): Effect => ({
  kind: 'relic_dig',
  relic,
})
