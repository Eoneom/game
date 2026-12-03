import {
  applyQuietHours,
  calendarJitter,
  normalizeHordeDuration,
  parisHour,
  planNextStart,
  scaleWorldEventMs,
  timesFromStart,
} from '#core/world-event/calendar'
import {
  announcedMessage,
  finishedMessage,
  firstSentence,
  startedMessage,
  waveMessage,
} from '#core/world-event/announcement'
import {
  isScheduledWorldEventCode,
  isStoryWorldEventCode,
  worldEventKindOf,
} from '#core/world-event/constant/code'
import {
  HORDE_MIN_POWER,
  WORLD_EVENT_CALENDAR,
} from '#core/world-event/constant/rules'
import {
  boneCarts,
  cityPower,
  hordeComposition,
  hordePower,
  lootableTotal,
  pickHordeOrigin,
  troopPower,
  waveAt,
  waveCount,
  waveSpawnAt,
  waveStagger,
} from '#core/world-event/horde'
import {
  chebyshev,
  manhattan,
  pickRegionCenter,
  regionContains,
  regionsOverlap,
  seededRadius,
} from '#core/world-event/region'
import { REGION_EXTENT_FACTOR } from '#core/world-event/region-shape'
import {
  destroyedRatio,
  hordeRewards,
  hordeTier,
  hordeValueShares,
  personalScore,
  rewardResources,
} from '#core/world-event/score'
import { storyEventProblems } from '#core/world-event/story'
import type { StoryEventDefinition } from '#core/world-event/type/story-event'
import { DefenseCode } from '#core/defense/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import type { BattleStateJson } from '#core/combat/type/battle-stack'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

describe('world events (slice 053) — domain', () => {
  describe('codes', () => {
    it('tells scheduled codes from story codes and their kinds', () => {
      expect(isScheduledWorldEventCode('ash_night')).toBe(true)
      expect(isStoryWorldEventCode('story_gaze')).toBe(true)
      expect(isStoryWorldEventCode('story_')).toBe(false)
      expect(worldEventKindOf('mist')).toBe('environment')
      expect(worldEventKindOf('crashed_convoy')).toBe('opportunity')
      expect(worldEventKindOf('story_gaze')).toBe('story')
    })
  })

  describe('calendar', () => {
    const anchor_at = Date.UTC(2026, 10, 1, 9, 0)

    it('plans the first event from the anchor and the next from the previous start, with a deterministic jitter', () => {
      const first = planNextStart({
        code: 'radioactive_storm',
        previous_starts_at: null,
        anchor_at,
        now: anchor_at,
        scale: 1000,
      })
      const again = planNextStart({
        code: 'radioactive_storm',
        previous_starts_at: null,
        anchor_at,
        now: anchor_at,
        scale: 1000,
      })
      expect(first).toEqual(again)
      const rule = WORLD_EVENT_CALENDAR.radioactive_storm
      expect(first.starts_at - anchor_at).toBeGreaterThanOrEqual(Math.floor((rule.first_after_anchor_ms - rule.jitter_ms) / 1000))
      expect(first.starts_at - anchor_at).toBeLessThanOrEqual(Math.ceil((rule.first_after_anchor_ms + rule.jitter_ms) / 1000))
      expect(first.ends_at - first.starts_at).toBe(scaleWorldEventMs(rule.duration_ms, 1000))
      expect(first.starts_at - first.announce_at).toBe(scaleWorldEventMs(rule.announce_lead_ms, 1000))

      const next = planNextStart({
        code: 'radioactive_storm',
        previous_starts_at: first.starts_at,
        anchor_at,
        now: first.starts_at,
        scale: 1000,
      })
      expect(next.starts_at - first.starts_at).toBeGreaterThanOrEqual(Math.floor((rule.interval_ms - rule.jitter_ms) / 1000))
    })

    it('keeps the jitter within its bounds and seeded by code and previous start', () => {
      const jitter = calendarJitter({
        code: 'mist',
        previous_starts_at: 123,
        jitter_ms: DAY,
      })
      expect(Math.abs(jitter)).toBeLessThanOrEqual(DAY)
      expect(calendarJitter({
        code: 'mist',
        previous_starts_at: 123,
        jitter_ms: DAY,
      })).toBe(jitter)
      expect(calendarJitter({
        code: 'mist',
        previous_starts_at: 123,
        jitter_ms: 0,
      })).toBe(0)
    })

    it('never plans in the past: at least now + lead', () => {
      const now = anchor_at + 100 * DAY
      const planned = planNextStart({
        code: 'merchant_caravan',
        previous_starts_at: anchor_at,
        anchor_at,
        now,
        scale: 1000,
      })
      expect(planned.starts_at).toBeGreaterThanOrEqual(now + scaleWorldEventMs(HOUR, 1000))
    })

    it('moves starts into 10:00–22:00 Paris at scale 1, hordes to 18:00, and ignores other scales', () => {
      const night = Date.UTC(2026, 10, 10, 2, 0)
      const moved = applyQuietHours({
        at: night,
        code: 'mist',
        scale: 1,
      })
      expect(parisHour(moved)).toBe(10)
      const evening = Date.UTC(2026, 10, 10, 22, 30)
      expect(parisHour(applyQuietHours({
        at: evening,
        code: 'mist',
        scale: 1,
      }))).toBe(10)
      expect(parisHour(applyQuietHours({
        at: night,
        code: 'ash_night',
        scale: 1,
      }))).toBe(18)
      expect(applyQuietHours({
        at: night,
        code: 'mist',
        scale: 500,
      })).toBe(night)
    })

    it('divides durations and leads by the game time scale', () => {
      const times = timesFromStart({
        code: 'ash_night',
        starts_at: 1_000_000,
        scale: 500,
      })
      expect(times.ends_at - times.starts_at).toBe(Math.ceil(36 * HOUR / 500))
      expect(times.starts_at - times.announce_at).toBe(Math.ceil(48 * HOUR / 500))
    })

    it('keeps horde durations within 24–48 h and on 6 h steps', () => {
      expect(normalizeHordeDuration(10 * HOUR)).toBe(24 * HOUR)
      expect(normalizeHordeDuration(40 * HOUR)).toBe(42 * HOUR)
      expect(normalizeHordeDuration(60 * HOUR)).toBe(48 * HOUR)
    })
  })

  describe('regions', () => {
    it('measures distances, contains cells in the organic outline and overlaps conservatively', () => {
      expect(chebyshev({
        x: 1,
        y: 1,
      }, {
        x: 4,
        y: 3,
      })).toBe(3)
      expect(manhattan({
        x: 1,
        y: 1,
      }, {
        x: 4,
        y: 3,
      })).toBe(5)
      const region = {
        center: {
          x: 10,
          y: 10,
        },
        radius: 5,
      }
      expect(regionContains(region, region.center)).toBe(true)
      // Within 70 % of the radius every cell is inside; past the outline's reach none is; off the world none is.
      expect(regionContains(region, {
        x: 13,
        y: 10,
      })).toBe(true)
      expect(regionContains(region, {
        x: 10 + Math.ceil(5 * REGION_EXTENT_FACTOR) + 1,
        y: 10,
      })).toBe(false)
      expect(regionContains({
        center: {
          x: 1,
          y: 1,
        },
        radius: 5,
      }, {
        x: 0,
        y: 1,
      })).toBe(false)
      expect(regionsOverlap(region, {
        center: {
          x: 21,
          y: 10,
        },
        radius: 6,
      })).toBe(true)
      expect(regionsOverlap(region, {
        center: {
          x: 10 + Math.ceil(11 * REGION_EXTENT_FACTOR) + 1,
          y: 10,
        },
        radius: 6,
      })).toBe(false)
    })

    it('draws a seeded radius of 13 to 20 (× 2.5 on the slice 055 continent)', () => {
      for (const seed of [
        'a',
        'b',
        'c',
        'd',
      ]) {
        expect(seededRadius(seed)).toBeGreaterThanOrEqual(13)
        expect(seededRadius(seed)).toBeLessThanOrEqual(20)
      }
    })

    it('centres a region on at least 3 human settlements, away from taken regions', () => {
      const settlements = [
        {
          x: 20,
          y: 20,
        },
        {
          x: 22,
          y: 21,
        },
        {
          x: 21,
          y: 24,
        },
        {
          x: 80,
          y: 80,
        },
      ]
      const center = pickRegionCenter({
        radius: 5,
        settlements,
        taken: [],
        recent: [],
        seed: 'x',
      })
      expect(center).not.toBeNull()
      expect(settlements.filter(settlement => regionContains({
        center: center!,
        radius: 5,
      }, settlement)).length).toBeGreaterThanOrEqual(3)
      // The cluster is taken: only the lone settlement far away remains, as a fallback.
      const elsewhere = pickRegionCenter({
        radius: 5,
        settlements,
        taken: [
          {
            center: {
              x: 21,
              y: 22,
            },
            radius: 12,
          },
        ],
        recent: [],
        seed: 'x',
      })
      expect(regionContains({
        center: elsewhere!,
        radius: 5,
      }, {
        x: 80,
        y: 80,
      })).toBe(true)
      // Fewer than 3 settlements anywhere: the best cell covering one of them.
      const fallback = pickRegionCenter({
        radius: 5,
        settlements: settlements.slice(2),
        taken: [],
        recent: [],
        seed: 'x',
      })
      expect(fallback).not.toBeNull()
      expect(settlements.slice(2).some(settlement => regionContains({
        center: fallback!,
        radius: 5,
      }, settlement))).toBe(true)
      expect(pickRegionCenter({
        radius: 5,
        settlements: [],
        taken: [],
        recent: [],
        seed: 'x',
      })).toBeNull()
    })
  })

  describe('horde sizing', () => {
    it('takes the larger of the stationed defence and the empire share', () => {
      const stationed = [
        {
          code: TroopCode.LEGIONNAIRE,
          count: 10,
        },
      ]
      const stationed_power = troopPower(stationed)
      const with_defenses = cityPower({
        stationed,
        reinforcements: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 5,
          },
        ],
        defenses: [
          {
            code: DefenseCode.PLASMA_BATTERY,
            count: 2,
          },
        ],
        empire_troops: stationed,
        city_count: 1,
      })
      expect(with_defenses).toBeGreaterThan(stationed_power * 1.5)
      // A city emptied before the spawn still faces its share of the empire.
      expect(cityPower({
        stationed: [],
        reinforcements: [],
        defenses: [],
        empire_troops: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 100,
          },
        ],
        city_count: 2,
      })).toBe(Math.round(troopPower([
        {
          code: TroopCode.LEGIONNAIRE,
          count: 100,
        },
      ]) / 2))
      // Carriers are not combat troops.
      expect(troopPower([
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 100,
        },
      ])).toBe(0)
    })

    it('applies the minimum power, the wave factor and the difficulty', () => {
      expect(hordePower({
        city_power: 0,
        wave: 0,
        difficulty: 1,
      })).toBe(Math.round(HORDE_MIN_POWER * 0.5))
      expect(hordePower({
        city_power: 1000,
        wave: 5,
        difficulty: 2,
      })).toBe(3200)
      expect(hordePower({
        city_power: 1000,
        wave: 20,
        difficulty: 1,
      })).toBe(2000)
    })

    it('splits the power between the four Liturgy units, at least one each', () => {
      const troops = hordeComposition(10)
      expect(troops.map(troop => troop.code)).toEqual([
        TroopCode.PENITENT_HORDE,
        TroopCode.HEMORRHAGE_CULTIST,
        TroopCode.WRAITH_LANCER,
        TroopCode.CINDER_TITAN,
      ])
      expect(troops.every(troop => troop.count >= 1)).toBe(true)
      const big = hordeComposition(100_000)
      expect(Math.abs(troopPower(big) - 100_000) / 100_000).toBeLessThan(0.05)
    })

    it('sends bone carts for 20 % of the unsheltered stock, none when nothing is lootable', () => {
      expect(boneCarts(0)).toBe(0)
      expect(boneCarts(1)).toBe(1)
      expect(boneCarts(150_000)).toBe(3)
      expect(lootableTotal({
        plastic: 1000,
        mushroom: 500,
        plasma: 10,
        water: 0,
      }, {
        plastic: 800,
        mushroom: 800,
        plasma: 0,
        water: 0,
      })).toBe(210)
    })

    it('times waves every 6 h, spawns them an hour ahead and staggers arrivals within 20 min', () => {
      expect(waveCount(36 * HOUR, 1)).toBe(6)
      expect(waveCount(Math.ceil(24 * HOUR / 500), 500)).toBe(4)
      expect(waveAt(0, 3, 1)).toBe(18 * HOUR)
      expect(waveSpawnAt(0, 1, 1)).toBe(5 * HOUR)
      const stagger = waveStagger({
        event_id: 'e',
        wave: 1,
        city_id: 'c',
        scale: 1,
      })
      expect(stagger).toBeGreaterThanOrEqual(0)
      expect(stagger).toBeLessThan(20 * 60 * 1000)
    })

    it('picks an origin at Manhattan distance 6–10 on an allowed cell', () => {
      const city = {
        x: 50,
        y: 50,
      }
      const origin = pickHordeOrigin({
        city,
        seed: 's',
        isAllowed: cell => cell.x !== 56,
      })
      expect(origin).not.toBeNull()
      const distance = manhattan(city, origin!)
      expect(distance).toBeGreaterThanOrEqual(6)
      expect(distance).toBeLessThanOrEqual(10)
      expect(origin!.x).not.toBe(56)
      expect(pickHordeOrigin({
        city,
        seed: 's',
        isAllowed: () => false,
      })).toBeNull()
    })
  })

  describe('score', () => {
    it('turns the destroyed share into tiers at 40 / 60 / 80 %', () => {
      expect(destroyedRatio(0, 0)).toBe(0)
      expect(hordeTier(destroyedRatio(39, 100))).toBe(0)
      expect(hordeTier(0.4)).toBe(1)
      expect(hordeTier(0.6)).toBe(2)
      expect(hordeTier(0.95)).toBe(3)
    })

    it('scores 1 point per 100 of value and 25 per held wave', () => {
      expect(personalScore({
        horde_value_destroyed: 1250,
        waves_held: 2,
      })).toBe(62)
    })

    it('splits the horde value destroyed with reinforcement owners by raw attack', () => {
      const state_json = {
        attacker_stacks: [],
        defender_stacks: [
          {
            kind: 'troop',
            code: TroopCode.LEGIONNAIRE,
            count: 10,
          },
          {
            kind: 'troop',
            code: TroopCode.LEGIONNAIRE,
            count: 10,
            player_id: 'ally',
          },
        ],
        attacker_origin: {
          x: 1,
          y: 1,
        },
        cumulative_attacker_losses: [
          {
            kind: 'troop',
            code: TroopCode.PENITENT_HORDE,
            count: 100,
          },
        ],
        cumulative_defender_losses: [],
        attacker_modifiers: {
          attack: 1,
          life: 1,
        },
        defender_modifiers: {
          attack: 1,
          life: 1,
        },
      } as unknown as BattleStateJson
      const shares = hordeValueShares({
        state_json,
        host_player_id: 'host',
      })
      expect(shares.map(share => share.player_id).sort()).toEqual([
        'ally',
        'host',
      ])
      expect(shares[0].value).toBe(shares[1].value)
    })

    it('rewards the server tier for everyone and the top 10, rank 1 more', () => {
      expect(hordeRewards({
        tier: 0,
        rank: 20,
      })).toEqual([])
      expect(hordeRewards({
        tier: 3,
        rank: 1,
      }).map(reward => [
        reward.hours,
        reward.water,
      ])).toEqual([
        [
          8,
          200,
        ],
        [
          8,
          1000,
        ],
      ])
      expect(hordeRewards({
        tier: 1,
        rank: 7,
      }).map(reward => reward.hours)).toEqual([
        2,
        4,
      ])
      expect(rewardResources({
        label: 'x',
        hours: 2,
        water: 100,
      }, {
        plastic: 100,
        mushroom: 50,
        plasma: 1,
        water: 2,
      })).toEqual({
        plastic: 200,
        mushroom: 100,
        plasma: 2,
        water: 104,
      })
    })
  })

  describe('announcements', () => {
    it('writes the French chat copy', () => {
      expect(announcedMessage({
        code: 'ash_night',
        now: 0,
        starts_at: 48 * HOUR,
        point: null,
        region_center: null,
      })).toBe('[Annonce] La Nuit des cendres tombera dans 48 h.')
      expect(announcedMessage({
        code: 'radioactive_storm',
        now: 0,
        starts_at: HOUR,
        point: null,
        region_center: {
          x: 42,
          y: 57,
        },
      })).toContain('(42, 57)')
      expect(finishedMessage({
        code: 'ash_night',
        destroyed_ratio: 0.72,
        tier: 2,
      })).toBe('Nuit des cendres terminée : 72 % des hordes repoussées (palier Argent).')
      expect(finishedMessage({ code: 'merchant_caravan' })).toBe('La caravane est repartie.')
      expect(waveMessage({
        wave: 3,
        wave_count: 6,
        arrive_from: 0,
        arrive_to: 0,
      })).toMatch(/^Vague 3\/6\u202F: les hordes sont en marche/)
      expect(firstSentence('Une phrase. Une autre.')).toBe('Une phrase.')
    })

    it('announces where a drifting cloud forms and where it drifts (slice 071)', () => {
      expect(announcedMessage({
        code: 'radioactive_storm',
        now: 0,
        starts_at: HOUR,
        point: null,
        region_center: {
          x: 42,
          y: 57,
        },
        heading: 45,
      })).toBe('[Annonce] Une tempête radioactive se forme près de (42, 57) et dérivera vers le nord-est.')
      expect(announcedMessage({
        code: 'mist',
        now: 0,
        starts_at: HOUR,
        point: null,
        region_center: {
          x: 42,
          y: 57,
        },
        heading: 270,
      })).toBe('[Annonce] Une brume épaisse se forme près de (42, 57) et dérivera vers l\'ouest.')
      expect(startedMessage({
        code: 'radioactive_storm',
        now: 0,
        starts_at: 0,
        point: null,
        region_center: {
          x: 42,
          y: 57,
        },
        heading: 180,
      })).toBe('La tempête radioactive s\'abat sur (42, 57) et dérive vers le sud.')
      // Static (a row planned before slice 071): the 053 copy.
      expect(startedMessage({
        code: 'mist',
        now: 0,
        starts_at: 0,
        point: null,
        region_center: {
          x: 42,
          y: 57,
        },
        heading: null,
      })).toBe('La brume recouvre la région de (42, 57).')
    })
  })

  describe('story validation', () => {
    const references = {
      relic_powers: { ostrel_prism: [ 'prism.resonance' ] },
      journal_entries: [ 'frag.world.1' ],
      quest_codes: [ 'lore_before_01' ],
    }
    const text = {
      title: 'Titre',
      body: 'Texte.',
    }
    const event = (overrides: Partial<StoryEventDefinition>): StoryEventDefinition => ({
      code: 'story_a',
      trigger: {
        kind: 'after_days',
        days: 1,
      },
      announcement_lead_hours: 0,
      effects: [],
      ...overrides,
    })

    it('accepts a consistent pack', () => {
      expect(storyEventProblems([
        event({
          effects: [
            {
              kind: 'unlock_journal_entry',
              entry_code: 'frag.world.1',
            },
            {
              kind: 'start_story_quest_for_all',
              quest_code: 'lore_before_01',
            },
          ],
        }),
        event({
          code: 'story_b',
          trigger: {
            kind: 'relic',
            relic_code: 'ostrel_prism',
            power_id: 'prism.resonance',
          },
        }),
      ], {
        story_a: text,
        story_b: text,
      }, references)).toEqual([])
    })

    it('refuses unknown counters, relics, powers, entries, duplicate codes and after_event cycles', () => {
      const problems = storyEventProblems([
        event({
          trigger: {
            kind: 'server_counter',
            counter: 'attacks_won' as never,
            total: 3,
          },
        }),
        event({
          trigger: {
            kind: 'relic',
            relic_code: 'ostrel_prism',
            power_id: 'prism.focus',
          },
        }),
        event({
          code: 'story_c',
          trigger: {
            kind: 'after_event',
            code: 'story_d',
            delay_hours: 1,
          },
          effects: [
            {
              kind: 'unlock_journal_entry',
              entry_code: 'frag.world.9',
            },
          ],
        }),
        event({
          code: 'story_d',
          trigger: {
            kind: 'after_event',
            code: 'story_c',
            delay_hours: 1,
          },
        }),
      ], {
        story_a: text,
        story_c: text,
        story_d: text,
      }, references)
      expect(problems.some(problem => problem.includes('unknown counter'))).toBe(true)
      expect(problems.some(problem => problem.includes('unknown power'))).toBe(true)
      expect(problems.some(problem => problem.includes('duplicate'))).toBe(true)
      expect(problems.some(problem => problem.includes('unknown journal entry'))).toBe(true)
      expect(problems.some(problem => problem.includes('cycle'))).toBe(true)
    })
  })
})
