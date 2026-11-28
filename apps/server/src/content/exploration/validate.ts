import { conditionsHold } from '#core/expedition/condition'
import type { StoryContext } from '#core/expedition/type'
import { FactionCode } from '#core/faction/constant/code'
import {
  CHAIN_IDS,
  LORE_ARCS,
  RELIC_CODES,
  type ArcId,
  type ChainId,
} from '#core/journal/constant/arc'
import { JournalService } from '#core/journal/service'
import { SITE_TYPE_CODES } from '#core/site/constant/type'
import { TroopCode } from '#core/troop/constant/code'
import {
  TroopRole,
  troop_role,
} from '#core/troop/constant/role'
import type { ExplorationContent } from '#content/exploration/index'
import type {
  ChoiceDefinition,
  Effect,
  FragmentDefinition,
  SiteEventDefinition,
} from '#content/exploration/schema'

/** Length limits of slice 051 (characters). */
const CONTENT_TEXT_LIMITS = {
  event_title: 50,
  event_text: 450,
  choice_label: 40,
  choice_hint: 90,
  requirement_text: 90,
  outcome_text: 300,
  fragment_title: 50,
  fragment_source: 80,
  fragment_text: 900,
  site_name: 50,
  site_description: 160,
} as const

/** Tier-1 maxima of a `resources` effect (slice 049). */
const CONTENT_RESOURCE_MAX = {
  plastic: 1500,
  mushroom: 1500,
  plasma: 600,
  water: 200,
} as const

const RECRUIT_ROLES: TroopRole[] = [
  TroopRole.SCOUT,
  TroopRole.CARRIER,
  TroopRole.FOUNDER,
  TroopRole.CULTIVATOR,
  TroopRole.SALVAGER,
]
const TROOP_CODES = new Set<string>(Object.values(TroopCode))
const PLACEHOLDER = /\{(x|y|direction|distance)\}/
const ANY_BRACE = /[{}]/
const NBSP = '[  ]'

/** French typography of slice 051: no plain space inside « », none before ; : ! ? */
export const typographyProblems = (text: string): string[] => {
  const problems: string[] = []
  if (/« /.test(text) || /«(?![\u00A0\u202F])/.test(text)) {
    problems.push('« must be followed by a non-breaking space')
  }
  if (/ »/.test(text) || new RegExp(`(?<!${NBSP})»`).test(text)) {
    problems.push('» must be preceded by a non-breaking space')
  }
  if (/ [;:!?]/.test(text)) {
    problems.push('plain space before ; : ! ?')
  }
  if (text.trim() !== text || text.length === 0) {
    problems.push('empty or padded text')
  }
  return problems
}

const isInt = (value: number) => Number.isInteger(value)

type Visit = (effect: Effect, inside_on_loss: boolean) => void

const walkEffects = (effects: Effect[], visit: Visit, inside_on_loss = false): void => {
  for (const effect of effects) {
    visit(effect, inside_on_loss)
    if (effect.kind === 'skirmish') {
      walkEffects(effect.on_win, visit, inside_on_loss)
      walkEffects(effect.on_loss, visit, true)
    }
  }
}

/** Every effect of an event, skirmish branches included. */
export const eventEffects = (event: SiteEventDefinition): Effect[] => {
  const all: Effect[] = []
  for (const choice of event.choices) {
    for (const outcome of choice.outcomes) {
      walkEffects(outcome.effects, effect => all.push(effect))
    }
  }
  return all
}

/** The choice can grant `fragment_id` on every outcome, directly or after a won skirmish. */
const choiceReachesFragment = (choice: ChoiceDefinition, fragment_id: string): boolean => choice.outcomes.every(outcome => {
  const grants = (effects: Effect[]): boolean => effects.some(effect => (effect.kind === 'fragment' && 'id' in effect && effect.id === fragment_id)
    || (effect.kind === 'skirmish' && grants(effect.on_win)))
  return grants(outcome.effects)
})

interface EventScope {
  kind: 'public' | 'trouvaille' | 'chain_step' | 'dig'
  chain?: ChainId
}

/**
 * Structural checks of slice 049 « Validation tests » on any content pack (the real one or a test fixture). Coverage
 * counts (events per type, totals) are checked on the real content by `content.spec.ts`. Returns readable problems.
 */
export const validateExplorationContent = (content: ExplorationContent): string[] => {
  const problems: string[] = []
  const report = (where: string, problem: string) => problems.push(`${where}: ${problem}`)
  const checkText = (where: string, text: string | undefined, max: number) => {
    if (text === undefined) {
      return
    }
    if (text.length > max) {
      report(where, `text longer than ${max} (${text.length})`)
    }
    for (const problem of typographyProblems(text)) {
      report(where, problem)
    }
  }
  const checkRange = (where: string, range: readonly [number, number], max?: number) => {
    const [
      min,
      top,
    ] = range
    if (!isInt(min) || !isInt(top) || min < 0 || min > top) {
      report(where, `invalid range [${min}, ${top}]`)
    }
    if (max !== undefined && top > max) {
      report(where, `maximum ${top} above ${max}`)
    }
  }

  // Site types.
  const type_codes = new Set<string>()
  for (const type of content.source.site_types) {
    if (type_codes.has(type.code)) {
      report(type.code, 'duplicate site type')
    }
    type_codes.add(type.code)
    checkText(`${type.code}.name`, type.name, CONTENT_TEXT_LIMITS.site_name)
    checkText(`${type.code}.description`, type.description, CONTENT_TEXT_LIMITS.site_description)
    if (type.visits < 1 || !isInt(type.visits) || type.spawn_weight <= 0 || type.tier_weights.every(weight => weight <= 0)) {
      report(type.code, 'invalid visits or weights')
    }
  }

  // Fragments.
  const fragment_ids = new Set<string>()
  const revealing_fragments = new Set<string>()
  for (const chain of content.source.chains) {
    for (const step of chain.steps) {
      if (step.site_type) {
        revealing_fragments.add(step.fragment_id)
      }
    }
  }
  for (const fragment of content.source.fragments) {
    if (fragment_ids.has(fragment.id)) {
      report(fragment.id, 'duplicate fragment id')
    }
    fragment_ids.add(fragment.id)
    const match = /^frag\.([a-z_]+)\.(\d+)$/.exec(fragment.id)
    if (!match || match[1] !== fragment.arc) {
      report(fragment.id, 'id must be frag.<arc>.<n>')
    }
    checkText(`${fragment.id}.title`, fragment.title, CONTENT_TEXT_LIMITS.fragment_title)
    checkText(`${fragment.id}.source`, fragment.source, CONTENT_TEXT_LIMITS.fragment_source)
    checkText(`${fragment.id}.text`, fragment.text, CONTENT_TEXT_LIMITS.fragment_text)
    const has_placeholder = PLACEHOLDER.test(fragment.text)
    if (has_placeholder && !revealing_fragments.has(fragment.id)) {
      report(fragment.id, 'placeholders only in chain fragments that reveal a site')
    }
    if (ANY_BRACE.test(fragment.text.replace(new RegExp(PLACEHOLDER, 'g'), ''))) {
      report(fragment.id, 'unknown placeholder')
    }
    if (fragment.relic_hint && !(RELIC_CODES as readonly string[]).includes(fragment.relic_hint)) {
      report(fragment.id, 'unknown relic hint')
    }
  }

  // Events.
  const scopes = new Map<string, EventScope>()
  for (const event of content.source.events) {
    scopes.set(event.id, { kind: event.site_type === 'trouvaille' ? 'trouvaille' : 'public' })
  }
  for (const chain of content.source.chains) {
    for (const step of chain.steps) {
      if (step.event) {
        scopes.set(step.event.id, {
          kind: 'chain_step',
          chain: chain.id,
        })
      }
    }
    if (chain.dig_event) {
      scopes.set(chain.dig_event.id, {
        kind: 'dig',
        chain: chain.id,
      })
    }
  }
  const seen_events = new Set<string>()
  const all_events = [
    ...content.source.events,
    ...content.source.chains.flatMap(chain => [
      ...chain.steps.flatMap(step => (step.event ? [ step.event ] : [])),
      ...(chain.dig_event ? [ chain.dig_event ] : []),
    ]),
  ]
  for (const event of all_events) {
    const scope = scopes.get(event.id) ?? { kind: 'public' }
    if (seen_events.has(event.id)) {
      report(event.id, 'duplicate event id')
    }
    seen_events.add(event.id)
    const match = /^evt\.([a-z_]+)\.(\d{2})$/.exec(event.id)
    const expected_middle = scope.chain ?? event.site_type
    if (!match || match[1] !== expected_middle) {
      report(event.id, `id must be evt.${expected_middle}.<nn>`)
    }
    if (scope.kind === 'public' && !(SITE_TYPE_CODES as readonly string[]).includes(event.site_type)) {
      report(event.id, 'unknown site type')
    }
    if (!isInt(event.weight) || event.weight <= 0) {
      report(event.id, 'weight must be a positive integer')
    }
    checkText(`${event.id}.title`, event.title, CONTENT_TEXT_LIMITS.event_title)
    checkText(`${event.id}.text`, event.text, CONTENT_TEXT_LIMITS.event_text)

    if (scope.kind === 'trouvaille') {
      if (event.choices.length !== 1 || event.choices[0].id !== 'auto') {
        report(event.id, 'a trouvaille has exactly one implicit choice `auto`')
      }
    } else {
      if (event.choices.length < 2 || event.choices.length > 3) {
        report(event.id, 'a site event has 2–3 choices')
      }
      const stances = event.choices.map(choice => choice.stance)
      if (new Set(stances).size !== stances.length) {
        report(event.id, 'at most one choice per stance')
      }
      if (!event.choices.some(choice => (choice.stance === 'careful' || choice.stance === 'leave') && !choice.requires?.length)) {
        report(event.id, 'needs a careful or leave choice without requirement')
      }
    }

    const choice_ids = new Set<string>()
    for (const choice of event.choices) {
      const where = `${event.id}.${choice.id}`
      if (choice_ids.has(choice.id)) {
        report(where, 'duplicate choice id')
      }
      choice_ids.add(choice.id)
      checkText(`${where}.label`, choice.label, CONTENT_TEXT_LIMITS.choice_label)
      checkText(`${where}.hint`, choice.hint, CONTENT_TEXT_LIMITS.choice_hint)
      checkText(`${where}.requirement_text`, choice.requirement_text, CONTENT_TEXT_LIMITS.requirement_text)
      if (choice.requires?.length && !choice.requirement_text) {
        report(where, 'a choice with requirements needs a requirement_text')
      }
      if (choice.outcomes.length === 0) {
        report(where, 'at least one outcome')
      }
      if (choice.stance === 'leave' && choice.outcomes.some(outcome => outcome.effects.some(effect => effect.kind !== 'nothing'))) {
        report(where, 'a leave choice is always safe (nothing)')
      }
      const outcome_ids = new Set<string>()
      for (const outcome of choice.outcomes) {
        const outcome_where = `${where}.${outcome.id}`
        if (outcome_ids.has(outcome.id)) {
          report(outcome_where, 'duplicate outcome id')
        }
        outcome_ids.add(outcome.id)
        if (!isInt(outcome.weight) || outcome.weight <= 0) {
          report(outcome_where, 'weight must be a positive integer')
        }
        checkText(`${outcome_where}.text`, outcome.text, CONTENT_TEXT_LIMITS.outcome_text)
        const has_chain_start = outcome.effects.some(effect => effect.kind === 'fragment' && 'chain_start' in effect)
        walkEffects(outcome.effects, (effect, inside_on_loss) => {
          switch (effect.kind) {
          case 'resources':
            for (const resource of [
              'plastic',
              'mushroom',
              'plasma',
              'water',
            ] as const) {
              const range = effect[resource]
              if (range) {
                checkRange(`${outcome_where}.${resource}`, range, CONTENT_RESOURCE_MAX[resource])
              }
            }
            break
          case 'fragment':
            if ('id' in effect && !content.fragments.has(effect.id)) {
              report(outcome_where, `unknown fragment ${effect.id}`)
            }
            if ('lore' in effect && !(LORE_ARCS as readonly string[]).includes(effect.lore)) {
              report(outcome_where, `unknown lore arc ${effect.lore}`)
            }
            if ('chain_start' in effect && effect.chain_start !== 'any') {
              const known = (CHAIN_IDS as readonly string[]).includes(effect.chain_start)
              if (!known || (content.chains.size > 0 && !content.chains.has(effect.chain_start))) {
                report(outcome_where, `unknown chain ${effect.chain_start}`)
              }
            }
            break
          case 'reveal_site': {
            const chain = content.chains.get(effect.chain)
            if (!chain?.steps.some(step => step.step === effect.step)) {
              report(outcome_where, `unknown chain step ${effect.chain}.${effect.step}`)
            }
            if (scope.kind !== 'chain_step' && !has_chain_start) {
              report(outcome_where, 'reveal_site only in chain step events or with chain_start')
            }
            checkRange(`${outcome_where}.anchor`, effect.anchor.distance)
            break
          }
          case 'troop_loss': {
            const max_ratio = inside_on_loss ? 0.9 : 0.6
            if (!(effect.ratio > 0 && effect.ratio <= max_ratio)) {
              report(outcome_where, `troop_loss ratio must be in ]0, ${max_ratio}]`)
            }
            break
          }
          case 'skirmish':
            if (scope.kind === 'trouvaille') {
              report(outcome_where, 'no skirmish in a trouvaille')
            }
            if (effect.guardians.length === 0) {
              report(outcome_where, 'a skirmish needs guardians')
            }
            for (const guardian of effect.guardians) {
              if (!TROOP_CODES.has(guardian.code) || troop_role[guardian.code] !== TroopRole.COMBAT) {
                report(outcome_where, `guardian ${guardian.code} must be a combat unit`)
              }
              if (!isInt(guardian.count) || guardian.count <= 0) {
                report(outcome_where, 'guardian counts are positive integers')
              }
            }
            break
          case 'recruits':
            if (!RECRUIT_ROLES.includes(effect.role)) {
              report(outcome_where, `recruits role ${effect.role} not allowed`)
            }
            checkRange(`${outcome_where}.recruits`, effect.count)
            break
          case 'reveal_area':
            if (!isInt(effect.radius) || effect.radius < 1 || effect.radius > 4) {
              report(outcome_where, 'reveal_area radius in 1–4')
            }
            break
          case 'delay':
            if (!isInt(effect.minutes) || effect.minutes <= 0) {
              report(outcome_where, 'delay minutes are positive integers')
            }
            break
          case 'relic_dig':
            if (scope.kind !== 'dig') {
              report(outcome_where, 'relic_dig only in dig events')
            }
            if (!(RELIC_CODES as readonly string[]).includes(effect.relic)) {
              report(outcome_where, `unknown relic ${effect.relic}`)
            }
            break
          case 'deplete_site':
            if (scope.kind !== 'public') {
              report(outcome_where, 'deplete_site only at public sites')
            }
            break
          case 'nothing':
            break
          }
        })
      }
    }
  }

  // Chains.
  for (const chain of content.source.chains) {
    const steps = [ ...chain.steps ].sort((a, b) => a.step - b.step)
    steps.forEach((step, index) => {
      if (step.step !== index + 1) {
        report(chain.id, 'steps must be contiguous from 1')
      }
      if (!fragment_ids.has(step.fragment_id)) {
        report(`${chain.id}.${step.step}`, `unknown fragment ${step.fragment_id}`)
      }
      if (step.site_type && (!step.anchor || !step.site_name)) {
        report(`${chain.id}.${step.step}`, 'a revealing step needs an anchor and a site name')
      }
      if (step.step >= 2 && !(chain.acquisition === 'excavate' && index === steps.length - 1 && chain.dig_event)) {
        if (!step.event) {
          report(`${chain.id}.${step.step}`, 'steps ≥ 2 need an event')
        } else if (!step.event.choices.filter(choice => choice.stance !== 'leave').every(choice => choiceReachesFragment(choice, step.fragment_id))) {
          report(`${chain.id}.${step.step}`, 'every non-leave choice must reach the step fragment')
        }
      }
    })
    if (steps.length < 5 || steps.length > 7) {
      report(chain.id, '5–7 fragments per chain')
    }
    if (chain.acquisition === 'excavate') {
      const last_revealing = steps.filter(step => step.site_type).at(-1)
      if (last_revealing?.site_type !== 'dig') {
        report(chain.id, 'the last revealing step of an excavation chain reveals a dig site')
      }
      const digs = chain.dig_event ? eventEffects(chain.dig_event).filter(effect => effect.kind === 'relic_dig') : []
      if (!digs.some(effect => effect.kind === 'relic_dig' && effect.relic === chain.relic)) {
        report(chain.id, 'the dig event needs relic_dig for the chain relic')
      }
    }
    const public_starts = content.source.events.flatMap(eventEffects)
      .some(effect => effect.kind === 'fragment' && 'chain_start' in effect && (effect.chain_start === 'any' || effect.chain_start === chain.id))
    if (!public_starts) {
      report(chain.id, 'no chain_start source in public events')
    }
  }

  // Reachability of loose lore fragments.
  for (const fragment of unreachableLoreFragments(content)) {
    report(fragment.id, 'not reachable by a lore outcome')
  }

  return problems
}

/**
 * Fixpoint from a fresh player who only collects loose lore (no chain): every `lore` arc with a drawable source event
 * yields any fragment whose conditions hold, until nothing new comes.
 */
const unreachableLoreFragments = (content: ExplorationContent): FragmentDefinition[] => {
  const lore_fragments = content.source.fragments.filter(fragment => (LORE_ARCS as readonly string[]).includes(fragment.arc))
  const owned = new Set<string>()
  const story = (): StoryContext => {
    const counts: Partial<Record<ArcId, number>> = {}
    for (const id of owned) {
      const arc = content.fragments.get(id)?.arc
      if (arc) {
        counts[arc] = (counts[arc] ?? 0) + 1
      }
    }
    return {
      faction_code: FactionCode.THE_CONFEDERATION,
      owned_fragment_ids: owned,
      fragment_counts: counts,
      chain_steps: {},
      completed_chains: new Set(),
    }
  }
  let changed = true
  while (changed) {
    changed = false
    const context = { story: story() }
    const arcs_with_source = new Set<string>()
    for (const event of content.source.events) {
      if (!conditionsHold(event.conditions, context)) {
        continue
      }
      for (const effect of eventEffects(event)) {
        if (effect.kind === 'fragment' && 'lore' in effect) {
          arcs_with_source.add(effect.lore)
          // `last_years` falls back to `before` while locked or exhausted (slice 049 lore draw).
          if (effect.lore === 'last_years') {
            arcs_with_source.add('before')
          }
        }
        if (effect.kind === 'fragment' && 'chain_start' in effect) {
          // Without a startable chain, `chain_start` falls back to a `before` fragment.
          arcs_with_source.add('before')
        }
      }
    }
    for (const fragment of lore_fragments) {
      if (owned.has(fragment.id) || !arcs_with_source.has(fragment.arc)) {
        continue
      }
      if (!JournalService.isArcUnlocked(fragment.arc, context.story) || !conditionsHold(fragment.conditions, context)) {
        continue
      }
      owned.add(fragment.id)
      changed = true
    }
  }
  return lore_fragments.filter(fragment => !owned.has(fragment.id))
}
