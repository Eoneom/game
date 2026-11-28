import { BuildingCode } from '#core/building/constant/code'
import { DefenseCode } from '#core/defense/constant/code'
import { FactionCode } from '#core/faction/constant/code'
import {
  GUILD_CODES,
  GuildCode,
  GuildServiceCode,
  serviceGuild,
} from '#core/guild/constant/code'
import {
  GUILD_BUILDINGS,
  GUILD_TROOPS,
  exclusiveGuild,
  guildExclusives,
  isExclusiveDormant,
} from '#core/guild/constant/exclusive'
import { GuildError } from '#core/guild/error'
import { GuildService } from '#core/guild/service'
import {
  EMPTY_GUILD_PLAYER_STATE,
  type GuildJob,
  type GuildMembership,
} from '#core/guild/type'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'

const DAY = 24 * 60 * 60 * 1000

const member = (overrides: Partial<GuildMembership> = {}): GuildMembership => ({
  player_id: 'player',
  faction_code: FactionCode.THE_CONFEDERATION,
  system_controlled: false,
  guild_code: null,
  joined_at: null,
  left_at: null,
  change_count: 0,
  boost_steps: 0,
  strikes: {
    at: [],
    ban_until: null,
  },
  state: { ...EMPTY_GUILD_PLAYER_STATE },
  ...overrides,
})

const job = (overrides: Partial<GuildJob> = {}): GuildJob => ({
  id: 'job',
  faction_code: FactionCode.THE_CONFEDERATION,
  guild_code: GuildCode.MERCHANTS,
  service_code: GuildServiceCode.ORDER,
  requester_id: 'requester',
  taker_id: null,
  status: 'open',
  params: {
    service: GuildServiceCode.ORDER,
    city_id: 'city',
    resources: {
      plastic: 100,
      mushroom: 0,
      plasma: 0,
    },
  },
  reward_water: 1000,
  escrow: {
    plastic: 0,
    mushroom: 0,
    plasma: 0,
    water: 1000,
  },
  payer_city_id: 'city',
  posted_at: 0,
  taken_at: null,
  deadline_at: null,
  resolved_at: null,
  waiting_for: {
    city_id: 'city',
    cell_id: 'cell',
  },
  ...overrides,
})

describe('GuildService (slice 056)', () => {
  describe('membership', () => {
    it('joins for free the first time, refuses a member, a system player and an unknown guild', () => {
      const joined = GuildService.join(member(), GuildCode.BUILDERS, 1_000)
      expect(joined.guild_code).toBe(GuildCode.BUILDERS)
      expect(joined.joined_at).toBe(1_000)
      expect(() => GuildService.join(joined, GuildCode.ARMY, 2_000)).toThrow(GuildError.ALREADY_MEMBER)
      expect(() => GuildService.join(member({ system_controlled: true }), GuildCode.ARMY, 0)).toThrow(GuildError.SYSTEM_PLAYER)
      expect(() => GuildService.assertGuildCode('pirates')).toThrow(GuildError.UNKNOWN_GUILD)
    })

    it('counts each leave and waits 3 days × changes before the next join, the same guild included', () => {
      const first = GuildService.leave(member({
        guild_code: GuildCode.ARMY,
        boost_steps: 4 
      }), 0, 10 * DAY)
      expect(first.change_count).toBe(1)
      expect(first.boost_steps).toBe(0)
      expect(GuildService.cooldownEndsAt(first)).toBe(13 * DAY)
      expect(() => GuildService.join(first, GuildCode.ARMY, 13 * DAY - 1)).toThrow(GuildError.COOLDOWN)
      const back = GuildService.join(first, GuildCode.ARMY, 13 * DAY)
      const second = GuildService.leave(back, 0, 20 * DAY)
      expect(GuildService.cooldownEndsAt(second)).toBe(26 * DAY)
      const third = GuildService.leave(GuildService.join(second, GuildCode.SHADOWS, 26 * DAY), 0, 30 * DAY)
      expect(GuildService.cooldownEndsAt(third)).toBe(39 * DAY)
    })

    it('refuses to leave while holding a taken job, or without a guild', () => {
      expect(() => GuildService.leave(member({ guild_code: GuildCode.HAULERS }), 1, 0)).toThrow(GuildError.JOB_IN_PROGRESS)
      expect(() => GuildService.leave(member(), 0, 0)).toThrow(GuildError.NOT_MEMBER)
    })
  })

  describe('boost', () => {
    it('costs 1 000 × n² water per step reached, 385 000 from 0 to 10', () => {
      expect(GuildService.boostCost(0, 1)).toBe(1_000)
      expect(GuildService.boostCost(4, 1)).toBe(25_000)
      expect(GuildService.boostCost(9, 1)).toBe(100_000)
      expect(GuildService.boostCost(0, 10)).toBe(385_000)
      expect(() => GuildService.boostCost(8, 3)).toThrow(GuildError.BOOST_MAX)
      expect(() => GuildService.boostCost(0, 0)).toThrow(GuildError.INVALID_STEPS)
    })

    it('climbs 10 % per step for economic guilds and 5 % for military ones', () => {
      expect(GuildService.boostMultiplier(GuildCode.MERCHANTS, 10)).toBeCloseTo(2)
      expect(GuildService.boostMultiplier(GuildCode.ARMY, 10)).toBeCloseTo(1.5)
      expect(GuildService.boostMultiplier(GuildCode.WARDENS, 1)).toBeCloseTo(1.05)
      expect(GuildService.boostMultiplier(null, 10)).toBe(1)
    })
  })

  describe('bonuses', () => {
    const bonuses = (guild_code: GuildCode, boost_steps = 0, technology_levels = {}) => GuildService.bonuses({
      membership: member({
        guild_code,
        boost_steps,
      }),
      technology_levels,
      at: 0,
    })

    it('applies each passive to its guild only', () => {
      expect(bonuses(GuildCode.BUILDERS).building_queue_extra).toBe(1)
      expect(bonuses(GuildCode.SCHOLARS).research_cost).toBeCloseTo(0.9)
      expect(bonuses(GuildCode.MERCHANTS)).toMatchObject({
        exchange_orders_extra: 2,
        exchange_convoy_speed: 1.25,
      })
      expect(bonuses(GuildCode.HAULERS)).toMatchObject({
        carrier_capacity: 1.2,
        return_carrier_speed: 1.25,
      })
      expect(bonuses(GuildCode.ARMY).movement_cap_extra).toBe(1)
      expect(bonuses(GuildCode.WARDENS).defense_duration).toBe(0.75)
      expect(bonuses(GuildCode.DIGGERS)).toMatchObject({
        site_hint: true,
        site_visibility: 1.5,
      })
      expect(bonuses(GuildCode.SHADOWS)).toMatchObject({
        espionage_extra: 1,
        hidden_wreckage_visible: true,
      })
      expect(bonuses(GuildCode.ARMY).building_queue_extra).toBe(0)
      expect(bonuses(GuildCode.BUILDERS).espionage_extra).toBe(0)
    })

    it('applies the boost of the member\'s guild empire-wide', () => {
      expect(bonuses(GuildCode.BUILDERS, 10).building_duration).toBeCloseTo(0.5)
      expect(bonuses(GuildCode.SCHOLARS, 5).research_duration).toBeCloseTo(1 / 1.5)
      expect(bonuses(GuildCode.MERCHANTS, 10).water_production).toBeCloseTo(2)
      expect(bonuses(GuildCode.HAULERS, 3).non_combat_speed).toBeCloseTo(1.3)
      expect(bonuses(GuildCode.ARMY, 10).troop_attack).toBeCloseTo(1.5)
      expect(bonuses(GuildCode.WARDENS, 10).defense_power).toBeCloseTo(1.5)
      expect(bonuses(GuildCode.DIGGERS, 10).site_reward).toBeCloseTo(2)
      expect(bonuses(GuildCode.SHADOWS, 10)).toMatchObject({
        spy_strength: 2,
        salvage_capacity: 2,
      })
      expect(bonuses(GuildCode.ARMY, 10).building_duration).toBe(1)
    })

    it('reads the guild technologies: Préfabrication, Méthode, Rétro-ingénierie, Stratigraphie', () => {
      expect(bonuses(GuildCode.BUILDERS, 0, { [TechnologyCode.BUILDERS_PREFAB]: 10 }).building_cost).toBeCloseTo(0.7)
      expect(bonuses(GuildCode.SCHOLARS, 0, { [TechnologyCode.SCHOLARS_METHOD]: 4 }).research_queue_extra).toBe(0)
      expect(bonuses(GuildCode.SCHOLARS, 0, { [TechnologyCode.SCHOLARS_METHOD]: 5 }).research_queue_extra).toBe(1)
      expect(bonuses(GuildCode.SCHOLARS, 0, { [TechnologyCode.SCHOLARS_METHOD]: 10 }).research_queue_extra).toBe(2)
      expect(bonuses(GuildCode.SCHOLARS, 0, { [TechnologyCode.SCHOLARS_REVERSE]: 3 })).toMatchObject({
        relic_study_speed: 1.45,
        relic_hint: true,
      })
      expect(bonuses(GuildCode.DIGGERS, 0, { [TechnologyCode.DIGGERS_STRATIGRAPHY]: 5 }).fragment_chance_bonus).toBeCloseTo(0.1)
      // Dormant: the levels are ignored outside the guild.
      expect(bonuses(GuildCode.ARMY, 0, { [TechnologyCode.BUILDERS_PREFAB]: 10 }).building_cost).toBe(1)
    })

    it('gives a received « Accord de recherche » to anyone until it ends', () => {
      const membership = member({
        state: {
          ...EMPTY_GUILD_PLAYER_STATE,
          research_agreement: {
            percent: 12,
            until: 1_000,
          },
        },
      })
      expect(GuildService.bonuses({
        membership,
        at: 999 
      }).research_cost).toBeCloseTo(0.88)
      expect(GuildService.bonuses({
        membership,
        at: 1_000 
      }).research_cost).toBe(1)
      expect(GuildService.bonuses({
        membership: {
          ...membership,
          guild_code: GuildCode.SCHOLARS 
        },
        at: 0,
      }).research_cost).toBeCloseTo(0.9 * 0.88)
    })
  })

  describe('board', () => {
    it('refuses a sixth open job for a requester', () => {
      expect(() => GuildService.assertCanPost({ open_jobs: 4 })).not.toThrow()
      expect(() => GuildService.assertCanPost({ open_jobs: 5 })).toThrow(GuildError.REQUESTER_LIMIT)
    })

    it('lets only a member of the job\'s guild and faction take it, never its requester, a struck or full member', () => {
      const taker = member({
        player_id: 'taker',
        guild_code: GuildCode.MERCHANTS,
      })
      expect(() => GuildService.assertCanTake({
        job: job(),
        membership: taker,
        taken_jobs: 1,
        at: 0 
      })).not.toThrow()
      expect(() => GuildService.assertCanTake({
        job: job(),
        membership: {
          ...taker,
          guild_code: GuildCode.ARMY 
        },
        taken_jobs: 0,
        at: 0 
      }))
        .toThrow(GuildError.NOT_MEMBER)
      expect(() => GuildService.assertCanTake({
        job: job(),
        membership: {
          ...taker,
          faction_code: FactionCode.THE_SYMBIOSIS 
        },
        taken_jobs: 0,
        at: 0 
      }))
        .toThrow(GuildError.NOT_MEMBER)
      expect(() => GuildService.assertCanTake({
        job: job(),
        membership: {
          ...taker,
          player_id: 'requester' 
        },
        taken_jobs: 0,
        at: 0 
      }))
        .toThrow(GuildError.OWN_JOB)
      expect(() => GuildService.assertCanTake({
        job: job(),
        membership: taker,
        taken_jobs: 2,
        at: 0 
      })).toThrow(GuildError.TAKER_LIMIT)
      expect(() => GuildService.assertCanTake({
        job: job(),
        membership: {
          ...taker,
          strikes: {
            at: [ 0 ],
            ban_until: 10 
          } 
        },
        taken_jobs: 0,
        at: 5,
      })).toThrow(GuildError.STRUCK)
      expect(() => GuildService.assertCanTake({
        job: job({ status: 'taken' }),
        membership: taker,
        taken_jobs: 0,
        at: 0 
      })).toThrow(GuildError.JOB_NOT_OPEN)
    })

    it('starts a 48 h deadline (72 h for raids and paid reinforcements) and reopens without progress', () => {
      const taken = GuildService.take(job(), 'taker', 100)
      expect(taken).toMatchObject({
        status: 'taken',
        taker_id: 'taker',
        deadline_at: 100 + 48 * 60 * 60 * 1000,
      })
      const raid = GuildService.take(job({ service_code: GuildServiceCode.COMMISSIONED_RAID }), 'taker', 0)
      expect(raid.deadline_at).toBe(72 * 60 * 60 * 1000)
      const reopened = GuildService.reopen({
        ...taken,
        waiting_for: {
          stage: 'delivery',
          cell_id: 'other',
          city_id: 'city',
          movement_id: 'movement',
          stay_since: 5,
        },
      })
      expect(reopened).toMatchObject({
        status: 'open',
        taker_id: null,
        deadline_at: null,
        escrow: job().escrow,
      })
      expect(reopened.waiting_for).toEqual({
        cell_id: 'other',
        city_id: 'city',
        stage: 'pickup',
      })
    })

    it('bans 24 h per strike and 7 days at the third strike within 30 days', () => {
      const one = GuildService.addStrike({
        at: [],
        ban_until: null 
      }, 0)
      expect(one.ban_until).toBe(DAY)
      const two = GuildService.addStrike(one, 2 * DAY)
      expect(two.ban_until).toBe(3 * DAY)
      const three = GuildService.addStrike(two, 4 * DAY)
      expect(three.ban_until).toBe(11 * DAY)
      const late = GuildService.addStrike({
        at: [
          0,
          DAY 
        ],
        ban_until: null 
      }, 40 * DAY)
      expect(late.at).toEqual([ 40 * DAY ])
      expect(late.ban_until).toBe(41 * DAY)
    })

    it('destroys a 5 % tax on the reward', () => {
      expect(GuildService.payout(1000)).toEqual({
        paid: 950,
        tax: 50 
      })
      expect(GuildService.payout(999)).toEqual({
        paid: 949,
        tax: 50 
      })
    })
  })

  describe('Maison de négoce', () => {
    it('converts at (60 + 3 × level) % of the value, plasma counting 4 ×', () => {
      expect(GuildService.houseRate(10)).toBeCloseTo(0.9)
      expect(GuildService.convert({
        from: 'plastic',
        to: 'mushroom',
        amount: 1000,
        house_level: 1 
      })).toBe(630)
      expect(GuildService.convert({
        from: 'plasma',
        to: 'plastic',
        amount: 100,
        house_level: 10 
      })).toBe(360)
      expect(GuildService.convert({
        from: 'mushroom',
        to: 'plasma',
        amount: 1000,
        house_level: 10 
      })).toBe(225)
    })
  })
})

describe('guild exclusives (slice 056 §3)', () => {
  it('gives every guild 2 to 3 exclusives and every service to its guild', () => {
    for (const code of GUILD_CODES) {
      const count = guildExclusives(code).length
      expect(count).toBeGreaterThanOrEqual(2)
      expect(count).toBeLessThanOrEqual(3)
    }
    expect(serviceGuild(GuildServiceCode.SALVAGE)).toBe(GuildCode.SHADOWS)
    expect(serviceGuild(GuildServiceCode.ASSISTED_BUILD)).toBe(GuildCode.BUILDERS)
  })

  it('is dormant outside its guild, never for regular codes', () => {
    expect(isExclusiveDormant('building', BuildingCode.ARMY_BARRACKS, GuildCode.ARMY)).toBe(false)
    expect(isExclusiveDormant('building', BuildingCode.ARMY_BARRACKS, GuildCode.BUILDERS)).toBe(true)
    expect(isExclusiveDormant('building', BuildingCode.ARMY_BARRACKS, null)).toBe(true)
    expect(isExclusiveDormant('troop', TroopCode.LEGIONNAIRE, null)).toBe(false)
    expect(isExclusiveDormant('defense', DefenseCode.WARDENS_BULWARK, GuildCode.WARDENS)).toBe(false)
    expect(exclusiveGuild('technology', TechnologyCode.SCHOLARS_METHOD)).toBe(GuildCode.SCHOLARS)
    expect(Object.keys(GUILD_BUILDINGS)).toHaveLength(8)
    expect(Object.keys(GUILD_TROOPS)).toHaveLength(8)
  })
})
