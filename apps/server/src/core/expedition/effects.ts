import type { ExplorationContent } from '#content/exploration/index'
import type {
  AnchorRule,
  Effect,
  OutcomeDefinition,
  Range,
} from '#content/exploration/schema'
import { CombatService } from '#core/combat/combat-service'
import {
  NEUTRAL_COMBAT_MODIFIERS,
  type BattleRoundSummary,
  type CombatModifiers,
} from '#core/combat/type/battle-stack'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { conditionsHold } from '#core/expedition/condition'
import {
  CHAIN_START_FACTION_WEIGHT,
  FRAGMENT_DUPLICATE_WATER,
} from '#core/expedition/constant/rules'
import {
  pickWeighted,
  type SeededRandom,
} from '#core/expedition/random'
import type {
  StoryContext,
  TroopProfile,
} from '#core/expedition/type'
import type { FactionCode } from '#core/faction/constant/code'
import type {
  ArcId,
  ChainId,
  LoreArcId,
  RelicCode,
} from '#core/journal/constant/arc'
import { JournalService } from '#core/journal/service'
import {
  SITE_TIER_GUARDIAN_MULTIPLIER,
  SITE_TIER_LOSS_MULTIPLIER,
  SITE_TIER_REWARD_MULTIPLIER,
  type SiteTier,
} from '#core/site/constant/rules'
import type { TroopCode } from '#core/troop/constant/code'
import type { TroopRole } from '#core/troop/constant/role'
import { resource_transport_weight } from '#core/troop/constant/transport-weight'
import { TroopService } from '#core/troop/service'
import type { TroopCount } from '#core/troop/type'
import type { Resource } from '#shared/resource'

export interface ResolveEnvironment {
  content: ExplorationContent
  /** The player's story before the outcome; never mutated. */
  story: StoryContext
  /** Arrival profile (requirements and troop conditions). */
  profile: TroopProfile
  faction_code: FactionCode
  /** `null` at private sites and for trouvailles: numbers are used as authored. */
  tier: SiteTier | null
  /** The owner's Arsenal modifiers for skirmishes (slice 027). */
  combat_modifiers: CombatModifiers
  /** The guardians' troop multiplier from the site's terrain (slice 055 §7); missing = 1. */
  terrain_defense?: number
  random: SeededRandom
  /** Stratigraphie (slice 056): chance of one more loose lore fragment when the outcome gave none; missing = 0. */
  extra_fragment_chance?: number
}

export interface GrantedFragment {
  fragment_id: string
  arc: ArcId
  chain: { chain: ChainId, step: number } | null
}

/** A private site to create for the next step of a chain. */
export interface PlannedReveal {
  chain: ChainId
  /** The step whose event is played at the new site. */
  step: number
  site_type: 'trace' | 'dig'
  site_name: string
  anchor: AnchorRule
}

export interface SkirmishResult {
  winner: 'attacker' | 'defender' | 'draw'
  guardians: TroopCount[]
  round_summaries: BattleRoundSummary[]
}

/** Everything an outcome does, computed without side effects; the app layer writes it (slice 049 « Effects »). */
export interface ResolutionPlan {
  /** Before the transport cap; duplicate water included. */
  resources_found: Resource
  survivors: TroopCount[]
  losses: TroopCount[]
  recruits: TroopCount[]
  fragments: GrantedFragment[]
  /** Fragments converted to water (duplicates or nothing left). */
  duplicates: number
  reveal_sites: PlannedReveal[]
  deplete_site: boolean
  /** 0 when the outcome reveals no area. */
  reveal_area_radius: number
  delay_minutes: number
  relic_digs: RelicCode[]
  skirmish: SkirmishResult | null
  /** Rebuild chains whose last fragment was just granted. */
  completed_chains: ChainId[]
}

const EMPTY_RESOURCES = (): Resource => ({
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
})

const rewardMultiplier = (tier: SiteTier | null) => (tier ? SITE_TIER_REWARD_MULTIPLIER[tier] : 1)
const lossMultiplier = (tier: SiteTier | null) => (tier ? SITE_TIER_LOSS_MULTIPLIER[tier] : 1)
const guardianMultiplier = (tier: SiteTier | null) => (tier ? SITE_TIER_GUARDIAN_MULTIPLIER[tier] : 1)

class OutcomeResolver {
  private readonly plan: ResolutionPlan
  private readonly troops = new Map<TroopCode, number>()
  private readonly initial = new Map<TroopCode, number>()
  private readonly recruited = new Map<TroopCode, number>()
  private readonly owned: Set<string>
  private readonly counts: Partial<Record<ArcId, number>>
  private readonly steps: Partial<Record<ChainId, number>>

  constructor(private readonly env: ResolveEnvironment, troops: TroopCount[]) {
    for (const troop of troops) {
      if (troop.count > 0) {
        this.troops.set(troop.code, (this.troops.get(troop.code) ?? 0) + troop.count)
        this.initial.set(troop.code, (this.initial.get(troop.code) ?? 0) + troop.count)
      }
    }
    this.owned = new Set(env.story.owned_fragment_ids)
    this.counts = { ...env.story.fragment_counts }
    this.steps = { ...env.story.chain_steps }
    this.plan = {
      resources_found: EMPTY_RESOURCES(),
      survivors: [],
      losses: [],
      recruits: [],
      fragments: [],
      duplicates: 0,
      reveal_sites: [],
      deplete_site: false,
      reveal_area_radius: 0,
      delay_minutes: 0,
      relic_digs: [],
      skirmish: null,
      completed_chains: [],
    }
  }

  run(effects: Effect[]): ResolutionPlan {
    this.apply(effects)
    const extra_chance = this.env.extra_fragment_chance ?? 0
    if (extra_chance > 0 && this.plan.fragments.length === 0 && this.env.random.next() < extra_chance) {
      this.grantLore('before')
    }
    this.plan.survivors = [ ...this.troops.entries() ]
      .filter(([
        , count 
      ]) => count > 0)
      .map(([
        code,
        count,
      ]) => ({
        code,
        count,
      }))
    this.plan.losses = [ ...this.initial.entries() ]
      .map(([
        code,
        count,
      ]) => ({
        code,
        count: count - (this.troops.get(code) ?? 0),
      }))
      .filter(loss => loss.count > 0)
    this.plan.recruits = [ ...this.recruited.entries() ].map(([
      code,
      count,
    ]) => ({
      code,
      count,
    }))
    return this.plan
  }

  private story(): StoryContext {
    return {
      ...this.env.story,
      owned_fragment_ids: this.owned,
      fragment_counts: this.counts,
      chain_steps: this.steps,
    }
  }

  private roll(range: Range | undefined, multiplier: number): number {
    if (!range) {
      return 0
    }
    return Math.round(this.env.random.int(range[0], range[1]) * multiplier)
  }

  private apply(effects: Effect[]): void {
    for (const effect of effects) {
      this.applyOne(effect)
    }
  }

  private applyOne(effect: Effect): void {
    const { tier } = this.env
    switch (effect.kind) {
    case 'resources': {
      const multiplier = rewardMultiplier(tier)
      this.plan.resources_found.plastic += this.roll(effect.plastic, multiplier)
      this.plan.resources_found.mushroom += this.roll(effect.mushroom, multiplier)
      this.plan.resources_found.plasma += this.roll(effect.plasma, multiplier)
      this.plan.resources_found.water += this.roll(effect.water, multiplier)
      return
    }
    case 'fragment':
      if ('id' in effect) {
        if (!this.grantById(effect.id)) {
          this.duplicate()
        }
      } else if ('lore' in effect) {
        if (!this.grantLore(effect.lore)) {
          this.duplicate()
        }
      } else if (!this.grantChainStart(effect.chain_start)) {
        this.duplicate()
      }
      return
    case 'reveal_site': {
      const chain = this.env.content.chains.get(effect.chain)
      const previous = chain?.steps.find(step => step.step === effect.step - 1)
      this.planReveal({
        chain: effect.chain,
        step: effect.step,
        site_type: previous?.site_type ?? 'trace',
        site_name: previous?.site_name ?? chain?.title ?? effect.chain,
        anchor: effect.anchor,
      })
      return
    }
    case 'troop_loss':
      this.loseTroops(effect.ratio, effect.roles)
      return
    case 'skirmish':
      this.fight(effect)
      return
    case 'recruits': {
      const code = TroopService.codesForFaction(this.env.faction_code).find(candidate => TroopService.roleFor(candidate) === effect.role)
      const count = this.env.random.int(effect.count[0], effect.count[1])
      if (code && count > 0) {
        this.recruited.set(code, (this.recruited.get(code) ?? 0) + count)
      }
      return
    }
    case 'deplete_site':
      this.plan.deplete_site = true
      return
    case 'reveal_area':
      this.plan.reveal_area_radius = Math.max(this.plan.reveal_area_radius, effect.radius)
      return
    case 'delay':
      this.plan.delay_minutes += effect.minutes
      return
    case 'relic_dig':
      this.plan.relic_digs.push(effect.relic)
      return
    case 'nothing':
      return
    }
  }

  private duplicate(): void {
    this.plan.duplicates += 1
    this.plan.resources_found.water += FRAGMENT_DUPLICATE_WATER * rewardMultiplier(this.env.tier)
  }

  private record(fragment_id: string, arc: ArcId, chain: GrantedFragment['chain']): void {
    this.owned.add(fragment_id)
    this.counts[arc] = (this.counts[arc] ?? 0) + 1
    this.plan.fragments.push({
      fragment_id,
      arc,
      chain,
    })
  }

  /** A named fragment; a chain fragment only when it is the player's next step. */
  private grantById(fragment_id: string): boolean {
    const fragment = this.env.content.fragments.get(fragment_id)
    if (!fragment || this.owned.has(fragment_id)) {
      return false
    }
    const chain_step = this.env.content.chain_step_by_fragment.get(fragment_id)
    if (chain_step) {
      return this.grantChainStep(chain_step.chain, chain_step.step)
    }
    this.record(fragment.id, fragment.arc, null)
    return true
  }

  private grantChainStep(chain_id: ChainId, step_number: number): boolean {
    const chain = this.env.content.chains.get(chain_id)
    const step = chain?.steps.find(candidate => candidate.step === step_number)
    if (!chain || !step || (this.steps[chain_id] ?? 0) !== step_number - 1 || this.owned.has(step.fragment_id)) {
      return false
    }
    this.steps[chain_id] = step_number
    this.record(step.fragment_id, chain_id, {
      chain: chain_id,
      step: step_number,
    })
    if (step.site_type && step.anchor) {
      this.planReveal({
        chain: chain_id,
        step: step_number + 1,
        site_type: step.site_type,
        site_name: step.site_name ?? chain.title,
        anchor: step.anchor,
      })
    }
    const last = Math.max(...chain.steps.map(candidate => candidate.step))
    if (chain.acquisition === 'rebuild' && step_number === last) {
      this.plan.completed_chains.push(chain_id)
    }
    return true
  }

  /**
   * A random fragment of the arc the player does not own, whose arc is open and whose conditions hold. While
   * `last_years` is locked or exhausted it falls back to `before` (slice 051 « Act II; else before »).
   */
  private grantLore(arc: LoreArcId): boolean {
    const story = this.story()
    const candidates = this.env.content.source.fragments.filter(fragment => fragment.arc === arc
      && !this.owned.has(fragment.id)
      && JournalService.isArcUnlocked(arc, story)
      && conditionsHold(fragment.conditions, {
        story,
        profile: this.env.profile,
      }))
    if (candidates.length > 0) {
      const fragment = candidates[this.env.random.int(0, candidates.length - 1)]
      this.record(fragment.id, fragment.arc, null)
      return true
    }
    return arc === 'last_years' ? this.grantLore('before') : false
  }

  /**
   * The first fragment of a chain the player has not started (`any`: the faction-flavoured chain weighs ×2); without
   * one, a loose `before` fragment.
   */
  private grantChainStart(target: 'any' | ChainId): boolean {
    const story = this.story()
    const chains = [ ...this.env.content.chains.values() ].filter(chain => {
      if (target !== 'any' && chain.id !== target) {
        return false
      }
      if ((this.steps[chain.id] ?? 0) > 0) {
        return false
      }
      const first = chain.steps.find(step => step.step === 1)
      const fragment = first && this.env.content.fragments.get(first.fragment_id)
      return Boolean(fragment) && conditionsHold(fragment?.conditions, {
        story,
        profile: this.env.profile,
      })
    })
    const chain = pickWeighted(chains, candidate => (target === 'any' && candidate.faction_flavour === this.env.faction_code
      ? CHAIN_START_FACTION_WEIGHT
      : 1), this.env.random)
    if (chain && this.grantChainStep(chain.id, 1)) {
      return true
    }
    return this.grantLore('before')
  }

  private planReveal(reveal: PlannedReveal): void {
    if (this.plan.reveal_sites.some(planned => planned.chain === reveal.chain)) {
      return
    }
    this.plan.reveal_sites.push(reveal)
  }

  /** Each eligible stack loses `floor(count × ratio × tier)`; at least one unit of the largest when the total is 0. */
  private loseTroops(ratio: number, roles?: TroopRole[]): void {
    const effective = Math.min(1, ratio * lossMultiplier(this.env.tier))
    const eligible = [ ...this.troops.entries() ]
      .filter(([
        code,
        count,
      ]) => count > 0 && (!roles || roles.includes(TroopService.roleFor(code))))
    let total = 0
    for (const [
      code,
      count,
    ] of eligible) {
      const lost = Math.floor(count * effective)
      total += lost
      this.troops.set(code, count - lost)
    }
    if (total === 0 && ratio > 0 && eligible.length > 0) {
      const [ largest ] = [ ...eligible ].sort((a, b) => b[1] - a[1])
      this.troops.set(largest[0], largest[1] - 1)
    }
  }

  private fight(effect: Extract<Effect, { kind: 'skirmish' }>): void {
    const guardians = effect.guardians.map(guardian => ({
      code: guardian.code,
      count: Math.ceil(guardian.count * guardianMultiplier(this.env.tier)),
    }))
    const attacker_stacks = [ ...this.troops.entries() ]
      .filter(([
        , count 
      ]) => count > 0)
      .map(([
        code,
        count,
      ]) => ({
        code,
        count,
      }))
    if (attacker_stacks.length === 0) {
      this.plan.skirmish = {
        winner: 'defender',
        guardians,
        round_summaries: [],
      }
      this.apply(effect.on_loss)
      return
    }
    const result = CombatService.simulateBattle({
      attacker_stacks,
      defender_stacks: guardians,
      attacker_strategy: effect.strategy ?? CombatStrategy.BALANCED,
      defender_strategy: CombatStrategy.BALANCED,
      attacker_modifiers: this.env.combat_modifiers,
      // Guardians defend the site's ground (slice 055 §7).
      ...(this.env.terrain_defense !== undefined && this.env.terrain_defense !== 1
        ? {
          defender_modifiers: {
            ...NEUTRAL_COMBAT_MODIFIERS,
            terrain: this.env.terrain_defense,
          },
        }
        : {}),
    })
    for (const code of [ ...this.troops.keys() ]) {
      this.troops.set(code, 0)
    }
    for (const stack of result.final_attacker_stacks) {
      if (stack.kind !== 'defense' && stack.kind !== 'militia') {
        this.troops.set(stack.code, stack.count)
      }
    }
    const winner = result.winner === BattleWinner.ATTACKER
      ? 'attacker'
      : result.winner === BattleWinner.DEFENDER ? 'defender' : 'draw'
    this.plan.skirmish = {
      winner,
      guardians,
      round_summaries: result.round_summaries,
    }
    this.apply(winner === 'attacker' ? effect.on_win : effect.on_loss)
  }
}

/** Applies an outcome to the expedition's troops; deterministic for a given random stream. */
export const resolveOutcome = ({
  outcome,
  troops,
  env,
}: {
  outcome: OutcomeDefinition
  troops: TroopCount[]
  env: ResolveEnvironment
}): ResolutionPlan => new OutcomeResolver(env, troops).run(outcome.effects)

/**
 * What the returning troops can carry (slice 049 « resources »): plastic, then mushroom, then plasma, then water, each
 * by its transport weight (water weighs 2); the rest is left behind.
 */
export const capCarriedResources = ({
  found,
  capacity,
}: {
  found: Resource
  capacity: number
}): { carried: Resource, left_behind: Resource } => {
  const carried = EMPTY_RESOURCES()
  const left_behind = EMPTY_RESOURCES()
  let free = Math.max(0, capacity)
  for (const resource of [
    'plastic',
    'mushroom',
    'plasma',
    'water',
  ] as const) {
    const weight = resource_transport_weight[resource]
    const amount = Math.min(found[resource], Math.floor(free / weight))
    carried[resource] = amount
    left_behind[resource] = found[resource] - amount
    free -= amount * weight
  }
  return {
    carried,
    left_behind,
  }
}

/** Picks the outcome of a choice by weight; the stream is `(seed, choice_id)`, so it was fixed at arrival. */
export const pickOutcome = (outcomes: OutcomeDefinition[], random: SeededRandom): OutcomeDefinition | null => pickWeighted(outcomes, outcome => outcome.weight, random)
