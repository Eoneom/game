import {
  GuildCode,
  GuildServiceCode,
  MILITARY_GUILD_CODES,
  isGuildCode,
} from '#core/guild/constant/code'
import {
  ARMY_EXTRA_MOVEMENTS,
  BUILDERS_EXTRA_QUEUE_SLOTS,
  DIGGERS_SITE_VISIBILITY,
  GUILD_BOOST_MAX_STEPS,
  GUILD_BOOST_STEP_COST,
  GUILD_BOOST_STEP_ECONOMIC,
  GUILD_BOOST_STEP_MILITARY,
  GUILD_COOLDOWN_PER_CHANGE_MS,
  GUILD_DEFAULT_DEADLINE_MS,
  GUILD_MAX_OPEN_JOBS,
  GUILD_MAX_TAKEN_JOBS,
  GUILD_SERVICE_DEADLINE_MS,
  GUILD_STRIKE_BAN_MS,
  GUILD_STRIKE_HEAVY_BAN_MS,
  GUILD_STRIKE_HEAVY_COUNT,
  GUILD_STRIKE_WINDOW_MS,
  GUILD_TAX_RATE,
  HAULERS_CARRIER_CAPACITY,
  HAULERS_RETURN_SPEED,
  HOUSE_BASE_RATE,
  HOUSE_RATE_PER_LEVEL,
  HOUSE_RESOURCE_VALUE,
  MERCHANTS_CONVOY_SPEED,
  MERCHANTS_EXTRA_ORDERS,
  METHOD_EXTRA_QUEUE_LEVELS,
  PREFAB_COST_PER_LEVEL,
  REVERSE_HINT_LEVEL,
  REVERSE_STUDY_SPEED_PER_LEVEL,
  SCHOLARS_RESEARCH_COST,
  SHADOWS_EXTRA_ESPIONAGE,
  STRATIGRAPHY_FRAGMENT_PER_LEVEL,
  WARDENS_DEFENSE_DURATION,
} from '#core/guild/constant/rules'
import { GuildError } from '#core/guild/error'
import type {
  ConvertibleResource,
  GuildBonuses,
  GuildJob,
  GuildMembership,
  GuildStrikes,
} from '#core/guild/type'
import { TechnologyCode } from '#core/technology/constant/code'
import { scaleGameDurationMs } from '#shared/game-time-scale'

export const NEUTRAL_GUILD_BONUSES: GuildBonuses = {
  guild_code: null,
  boost_steps: 0,
  boost: 1,
  building_queue_extra: 0,
  building_duration: 1,
  building_cost: 1,
  research_cost: 1,
  research_duration: 1,
  research_queue_extra: 0,
  exchange_orders_extra: 0,
  exchange_convoy_speed: 1,
  water_production: 1,
  carrier_capacity: 1,
  return_carrier_speed: 1,
  non_combat_speed: 1,
  movement_cap_extra: 0,
  troop_attack: 1,
  defense_duration: 1,
  defense_power: 1,
  site_hint: false,
  site_visibility: 1,
  site_reward: 1,
  espionage_extra: 0,
  spy_strength: 1,
  salvage_capacity: 1,
  hidden_wreckage_visible: false,
  relic_study_speed: 1,
  relic_hint: false,
  fragment_chance_bonus: 0,
}

/** Levels of the four guild technologies, read only for a member of their guild. */
type GuildTechnologyLevels = Partial<Record<
  TechnologyCode.BUILDERS_PREFAB | TechnologyCode.SCHOLARS_REVERSE | TechnologyCode.SCHOLARS_METHOD | TechnologyCode.DIGGERS_STRATIGRAPHY,
  number
>>

export class GuildService {
  static assertGuildCode(code: string): asserts code is GuildCode {
    if (!isGuildCode(code)) {
      throw new Error(GuildError.UNKNOWN_GUILD)
    }
  }

  /** Wait before the next join (game time): `3 days × guild_change_count` after the last leave; the first join is free. */
  static cooldownEndsAt(membership: Pick<GuildMembership, 'left_at' | 'change_count'>): number | null {
    if (membership.left_at === null || membership.change_count <= 0) {
      return null
    }
    return membership.left_at + scaleGameDurationMs(GUILD_COOLDOWN_PER_CHANGE_MS * membership.change_count)
  }

  static assertCanJoin(membership: GuildMembership, at: number): void {
    if (membership.system_controlled) {
      throw new Error(GuildError.SYSTEM_PLAYER)
    }
    if (membership.guild_code !== null) {
      throw new Error(GuildError.ALREADY_MEMBER)
    }
    const ends_at = this.cooldownEndsAt(membership)
    if (ends_at !== null && at < ends_at) {
      throw new Error(GuildError.COOLDOWN)
    }
  }

  static join(membership: GuildMembership, guild_code: GuildCode, at: number): GuildMembership {
    this.assertCanJoin(membership, at)
    return {
      ...membership,
      guild_code,
      joined_at: at,
      boost_steps: 0,
    }
  }

  /** Leaving counts as a change and ends the boost (§1 / §4); `taken_jobs` must be 0. */
  static leave(membership: GuildMembership, taken_jobs: number, at: number): GuildMembership {
    if (membership.guild_code === null) {
      throw new Error(GuildError.NOT_MEMBER)
    }
    if (taken_jobs > 0) {
      throw new Error(GuildError.JOB_IN_PROGRESS)
    }
    return {
      ...membership,
      guild_code: null,
      left_at: at,
      change_count: membership.change_count + 1,
      boost_steps: 0,
    }
  }

  /** Bonus per boost step: 10 % for economic guilds, 5 % for the military ones. */
  static boostStep(guild_code: GuildCode): number {
    return MILITARY_GUILD_CODES.has(guild_code) ? GUILD_BOOST_STEP_MILITARY : GUILD_BOOST_STEP_ECONOMIC
  }

  static boostMultiplier(guild_code: GuildCode | null, steps: number): number {
    if (guild_code === null) {
      return 1
    }
    return 1 + this.boostStep(guild_code) * Math.max(0, Math.min(GUILD_BOOST_MAX_STEPS, steps))
  }

  /** Water to buy `steps` more steps from `current`: Σ `BOOST_STEP_COST × n²` for each step reached. */
  static boostCost(current: number, steps: number): number {
    if (!Number.isInteger(steps) || steps < 1) {
      throw new Error(GuildError.INVALID_STEPS)
    }
    if (current + steps > GUILD_BOOST_MAX_STEPS) {
      throw new Error(GuildError.BOOST_MAX)
    }
    let cost = 0
    for (let n = current + 1; n <= current + steps; n++) {
      cost += GUILD_BOOST_STEP_COST * n * n
    }
    return cost
  }

  static bonuses({
    membership,
    technology_levels = {},
    at,
  }: {
    membership: Pick<GuildMembership, 'guild_code' | 'boost_steps' | 'state'>
    technology_levels?: GuildTechnologyLevels
    at: number
  }): GuildBonuses {
    const guild = membership.guild_code
    const agreement = membership.state.research_agreement
    const agreement_cost = agreement && agreement.until > at ? 1 - agreement.percent / 100 : 1
    if (guild === null) {
      return {
        ...NEUTRAL_GUILD_BONUSES,
        research_cost: agreement_cost,
      }
    }
    const boost = this.boostMultiplier(guild, membership.boost_steps)
    const level = (code: keyof GuildTechnologyLevels): number => technology_levels[code] ?? 0
    const is = (code: GuildCode) => guild === code
    const method_level = level(TechnologyCode.SCHOLARS_METHOD)
    return {
      ...NEUTRAL_GUILD_BONUSES,
      guild_code: guild,
      boost_steps: membership.boost_steps,
      boost,
      building_queue_extra: is(GuildCode.BUILDERS) ? BUILDERS_EXTRA_QUEUE_SLOTS : 0,
      building_duration: is(GuildCode.BUILDERS) ? 1 / boost : 1,
      building_cost: is(GuildCode.BUILDERS) ? Math.max(0, 1 - PREFAB_COST_PER_LEVEL * level(TechnologyCode.BUILDERS_PREFAB)) : 1,
      research_cost: (is(GuildCode.SCHOLARS) ? SCHOLARS_RESEARCH_COST : 1) * agreement_cost,
      research_duration: is(GuildCode.SCHOLARS) ? 1 / boost : 1,
      research_queue_extra: is(GuildCode.SCHOLARS) ? METHOD_EXTRA_QUEUE_LEVELS.filter(threshold => method_level >= threshold).length : 0,
      exchange_orders_extra: is(GuildCode.MERCHANTS) ? MERCHANTS_EXTRA_ORDERS : 0,
      exchange_convoy_speed: is(GuildCode.MERCHANTS) ? MERCHANTS_CONVOY_SPEED : 1,
      water_production: is(GuildCode.MERCHANTS) ? boost : 1,
      carrier_capacity: is(GuildCode.HAULERS) ? HAULERS_CARRIER_CAPACITY : 1,
      return_carrier_speed: is(GuildCode.HAULERS) ? HAULERS_RETURN_SPEED : 1,
      non_combat_speed: is(GuildCode.HAULERS) ? boost : 1,
      movement_cap_extra: is(GuildCode.ARMY) ? ARMY_EXTRA_MOVEMENTS : 0,
      troop_attack: is(GuildCode.ARMY) ? boost : 1,
      defense_duration: is(GuildCode.WARDENS) ? WARDENS_DEFENSE_DURATION : 1,
      defense_power: is(GuildCode.WARDENS) ? boost : 1,
      site_hint: is(GuildCode.DIGGERS),
      site_visibility: is(GuildCode.DIGGERS) ? DIGGERS_SITE_VISIBILITY : 1,
      site_reward: is(GuildCode.DIGGERS) ? boost : 1,
      espionage_extra: is(GuildCode.SHADOWS) ? SHADOWS_EXTRA_ESPIONAGE : 0,
      spy_strength: is(GuildCode.SHADOWS) ? boost : 1,
      salvage_capacity: is(GuildCode.SHADOWS) ? boost : 1,
      hidden_wreckage_visible: is(GuildCode.SHADOWS),
      relic_study_speed: is(GuildCode.SCHOLARS) ? 1 + REVERSE_STUDY_SPEED_PER_LEVEL * level(TechnologyCode.SCHOLARS_REVERSE) : 1,
      relic_hint: is(GuildCode.SCHOLARS) && level(TechnologyCode.SCHOLARS_REVERSE) >= REVERSE_HINT_LEVEL,
      fragment_chance_bonus: is(GuildCode.DIGGERS) ? STRATIGRAPHY_FRAGMENT_PER_LEVEL * level(TechnologyCode.DIGGERS_STRATIGRAPHY) : 0,
    }
  }

  /** Strikes inside the 30-day window, after adding one at `at`, and the ban it causes (§5 « Strikes »). */
  static addStrike(strikes: GuildStrikes, at: number): GuildStrikes {
    const window = scaleGameDurationMs(GUILD_STRIKE_WINDOW_MS)
    const recent = [
      ...strikes.at.filter(date => at - date < window),
      at 
    ]
    const ban = recent.length >= GUILD_STRIKE_HEAVY_COUNT ? GUILD_STRIKE_HEAVY_BAN_MS : GUILD_STRIKE_BAN_MS
    const ban_until = at + scaleGameDurationMs(ban)
    return {
      at: recent,
      ban_until: Math.max(ban_until, strikes.ban_until ?? 0),
    }
  }

  static recentStrikeCount(strikes: GuildStrikes, at: number): number {
    const window = scaleGameDurationMs(GUILD_STRIKE_WINDOW_MS)
    return strikes.at.filter(date => at - date < window).length
  }

  static assertCanPost({ open_jobs }: { open_jobs: number }): void {
    if (open_jobs >= GUILD_MAX_OPEN_JOBS) {
      throw new Error(GuildError.REQUESTER_LIMIT)
    }
  }

  /** Take rules (§5): member of the job's guild, not its requester, under the limit, not struck. */
  static assertCanTake({
    job,
    membership,
    taken_jobs,
    at,
  }: {
    job: GuildJob
    membership: GuildMembership
    taken_jobs: number
    at: number
  }): void {
    if (job.status !== 'open') {
      throw new Error(GuildError.JOB_NOT_OPEN)
    }
    if (membership.guild_code !== job.guild_code || membership.faction_code !== job.faction_code) {
      throw new Error(GuildError.NOT_MEMBER)
    }
    if (job.requester_id === membership.player_id) {
      throw new Error(GuildError.OWN_JOB)
    }
    if (membership.strikes.ban_until !== null && membership.strikes.ban_until > at) {
      throw new Error(GuildError.STRUCK)
    }
    if (taken_jobs >= GUILD_MAX_TAKEN_JOBS) {
      throw new Error(GuildError.TAKER_LIMIT)
    }
  }

  static deadlineMs(service: GuildServiceCode): number {
    return scaleGameDurationMs(GUILD_SERVICE_DEADLINE_MS[service] ?? GUILD_DEFAULT_DEADLINE_MS)
  }

  static take(job: GuildJob, taker_id: string, at: number): GuildJob {
    return {
      ...job,
      status: 'taken',
      taker_id,
      taken_at: at,
      deadline_at: at + this.deadlineMs(job.service_code),
    }
  }

  /** Abandon or missed deadline: back to `open` with the same escrow (§5); progress is forgotten. */
  static reopen(job: GuildJob): GuildJob {
    return {
      ...job,
      status: 'open',
      taker_id: null,
      taken_at: null,
      deadline_at: null,
      waiting_for: this.initialWaiting(job),
    }
  }

  /** What the trigger of a freshly posted (or reopened) job looks for, before any progress. */
  static initialWaiting(job: Pick<GuildJob, 'waiting_for'>): GuildJob['waiting_for'] {
    const {
      cell_id,
      city_id,
      target_player_id,
    } = job.waiting_for
    return {
      ...(cell_id ? { cell_id } : {}),
      ...(city_id ? { city_id } : {}),
      ...(target_player_id ? { target_player_id } : {}),
      ...(job.waiting_for.stage ? { stage: 'pickup' as const } : {}),
    }
  }

  /** The member's payout and the destroyed 5 % tax. */
  static payout(reward_water: number): { paid: number, tax: number } {
    const tax = Math.ceil(reward_water * GUILD_TAX_RATE)
    return {
      paid: reward_water - tax,
      tax,
    }
  }

  /** Maison de négoce rate: (60 + 3 × level) %. */
  static houseRate(level: number): number {
    return HOUSE_BASE_RATE + HOUSE_RATE_PER_LEVEL * level
  }

  /** Output of a conversion: value in, value out at the rate (plasma counts 4 ×). */
  static convert({
    from,
    to,
    amount,
    house_level,
  }: {
    from: ConvertibleResource
    to: ConvertibleResource
    amount: number
    house_level: number
  }): number {
    // Integer percent: no float drift (0.6 + 0.3 is not 0.9).
    const percent = Math.round(this.houseRate(house_level) * 100)
    return Math.floor(amount * HOUSE_RESOURCE_VALUE[from] * percent / (100 * HOUSE_RESOURCE_VALUE[to]))
  }
}
