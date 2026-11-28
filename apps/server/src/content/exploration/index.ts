import type { ChainId } from '#core/journal/constant/arc'
import type { SiteTypeCode } from '#core/site/constant/type'
import { SITE_TYPES } from '#content/exploration/site-types'
import { BUNKER_EVENTS } from '#content/exploration/events/bunker'
import { CONVOY_EVENTS } from '#content/exploration/events/convoy'
import { TOWER_EVENTS } from '#content/exploration/events/tower'
import { LABORATORY_EVENTS } from '#content/exploration/events/laboratory'
import { GROVE_EVENTS } from '#content/exploration/events/grove'
import { DEPOT_EVENTS } from '#content/exploration/events/depot'
import { ASH_ALTAR_EVENTS } from '#content/exploration/events/ash_altar'
import { SPRING_EVENTS } from '#content/exploration/events/spring'
import { TROUVAILLE_EVENTS } from '#content/exploration/events/trouvaille'
import { BEFORE_FRAGMENTS } from '#content/exploration/fragments/before'
import { LAST_YEARS_FRAGMENTS } from '#content/exploration/fragments/last_years'
import { WORLD_ENTRIES } from '#content/exploration/fragments/world'
import {
  CHAIN_FRAGMENTS,
  CHAINS,
} from '#content/exploration/chains/index'
import type {
  ChainDefinition,
  Effect,
  FragmentDefinition,
  SiteEventDefinition,
  SiteTypeDefinition,
  WorldEntryDefinition,
} from '#content/exploration/schema'

/** Everything an exploration content pack is made of (slice 049 « Content data format »). */
export interface ExplorationContentSource {
  site_types: SiteTypeDefinition[]
  /** Public site events and trouvailles; chain step and dig events live in their chains. */
  events: SiteEventDefinition[]
  /** Loose lore fragments and chain fragments. */
  fragments: FragmentDefinition[]
  chains: ChainDefinition[]
  world_entries: WorldEntryDefinition[]
}

/** Registries built once at import (Maps by id). */
export interface ExplorationContent {
  source: ExplorationContentSource
  site_types: Map<SiteTypeCode, SiteTypeDefinition>
  /** Every event by id: public, trouvailles, chain step events, dig events and their « Résurgence » variants. */
  events: Map<string, SiteEventDefinition>
  /** Public events by site type, plus `trouvaille`. */
  events_by_type: Map<string, SiteEventDefinition[]>
  fragments: Map<string, FragmentDefinition>
  chains: Map<ChainId, ChainDefinition>
  /** Chain fragment id → its chain and step. */
  chain_step_by_fragment: Map<string, { chain: ChainId, step: number }>
  world_entries: Map<string, WorldEntryDefinition>
}

/** Id of the « Résurgence » variant of a chain's dig event (slice 050): the same scene without the chain fragment. */
export const surfacingEventId = (dig_event_id: string): string => `${dig_event_id}.surfacing`

const withoutFragments = (effects: Effect[]): Effect[] => effects
  .filter(effect => effect.kind !== 'fragment')
  .map(effect => (effect.kind === 'skirmish'
    ? {
      ...effect,
      on_win: withoutFragments(effect.on_win),
      on_loss: withoutFragments(effect.on_loss),
    }
    : effect))

/** A dig event any player can attempt at a surfacing site: no fragment, the relic dig and guardians kept. */
const surfacingVariant = (dig_event: SiteEventDefinition): SiteEventDefinition => ({
  ...dig_event,
  id: surfacingEventId(dig_event.id),
  choices: dig_event.choices.map(choice => ({
    ...choice,
    outcomes: choice.outcomes.map(outcome => ({
      ...outcome,
      effects: withoutFragments(outcome.effects),
    })),
  })),
})

export const buildExplorationContent = (source: ExplorationContentSource): ExplorationContent => {
  const events = new Map<string, SiteEventDefinition>()
  const events_by_type = new Map<string, SiteEventDefinition[]>()
  for (const event of source.events) {
    events.set(event.id, event)
    events_by_type.set(event.site_type, [
      ...(events_by_type.get(event.site_type) ?? []),
      event,
    ])
  }
  const chain_step_by_fragment = new Map<string, { chain: ChainId, step: number }>()
  for (const chain of source.chains) {
    for (const step of chain.steps) {
      chain_step_by_fragment.set(step.fragment_id, {
        chain: chain.id,
        step: step.step,
      })
      if (step.event) {
        events.set(step.event.id, step.event)
      }
    }
    if (chain.dig_event) {
      events.set(chain.dig_event.id, chain.dig_event)
      events.set(surfacingEventId(chain.dig_event.id), surfacingVariant(chain.dig_event))
    }
  }

  return {
    source,
    site_types: new Map(source.site_types.map(type => [
      type.code,
      type,
    ])),
    events,
    events_by_type,
    fragments: new Map(source.fragments.map(fragment => [
      fragment.id,
      fragment,
    ])),
    chains: new Map(source.chains.map(chain => [
      chain.id,
      chain,
    ])),
    chain_step_by_fragment,
    world_entries: new Map(source.world_entries.map(entry => [
      entry.id,
      entry,
    ])),
  }
}

/** The first release content (slice 051 §2–§4). */
export const EXPLORATION_CONTENT_SOURCE: ExplorationContentSource = {
  site_types: SITE_TYPES,
  events: [
    ...BUNKER_EVENTS,
    ...CONVOY_EVENTS,
    ...TOWER_EVENTS,
    ...LABORATORY_EVENTS,
    ...GROVE_EVENTS,
    ...DEPOT_EVENTS,
    ...ASH_ALTAR_EVENTS,
    ...SPRING_EVENTS,
    ...TROUVAILLE_EVENTS,
  ],
  fragments: [
    ...BEFORE_FRAGMENTS,
    ...LAST_YEARS_FRAGMENTS,
    ...CHAIN_FRAGMENTS,
  ],
  chains: CHAINS,
  world_entries: WORLD_ENTRIES,
}

export const EXPLORATION_CONTENT: ExplorationContent = buildExplorationContent(EXPLORATION_CONTENT_SOURCE)
