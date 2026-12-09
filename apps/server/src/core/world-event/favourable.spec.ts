import { describe, expect, it } from 'vitest'

import {
  announcedMessage,
  finishedMessage,
  startedMessage,
} from '#core/world-event/announcement'
import { planNextStart } from '#core/world-event/calendar'
import {
  clearingCost,
  clearingEndsAt,
  clearingRadius,
  isCoveredSoon,
} from '#core/world-event/clearing'
import {
  isEnvironmentWorldEventCode,
  isSeedableWorldEventCode,
  SCHEDULED_WORLD_EVENT_CODES,
  WORLD_EVENT_KIND_BY_CODE,
} from '#core/world-event/constant/code'
import {
  DRIFT_SPEED_CELLS_PER_GAME_HOUR,
  MAX_ACTIVE_ENVIRONMENT,
  MAX_ACTIVE_FAVOURABLE,
  MAX_ACTIVE_HARMFUL,
  MAX_ACTIVE_NON_STORY,
  polarityOf,
  WORLD_EVENT_CALENDAR,
} from '#core/world-event/constant/rules'
import { planTrack } from '#core/world-event/region'
import { BUILDING_MAX_LEVEL } from '#core/building/constant/max-level'
import { BuildingCode } from '#core/building/constant/code'
import { TECHNOLOGY_MAX_LEVEL } from '#core/technology/constant/max-level'
import { TechnologyCode } from '#core/technology/constant/code'
import { GUILD_MAX_LEVEL } from '#core/guild/constant/exclusive'
import { PricingService } from '#core/pricing/service'
import { BuildingRequirement } from '#core/requirement/constant/building'
import { TechnologyRequirement } from '#core/requirement/constant/technology'
import { isOutsideLevelCap } from '#core/building/constant/level-cap'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const START = Date.UTC(2026, 11, 3, 12, 0)

describe('favourable weather and seeding (slice 076) — core', () => {
  describe('codes, polarity and calendar', () => {
    it('adds the three Embellies as scheduled environmental codes, favourable, with their speeds', () => {
      for (const code of [
        'fertile_rain',
        'clear_sky',
        'tailwind',
      ] as const) {
        expect(SCHEDULED_WORLD_EVENT_CODES).toContain(code)
        expect(WORLD_EVENT_KIND_BY_CODE[code]).toBe('environment')
        expect(isEnvironmentWorldEventCode(code)).toBe(true)
        expect(isSeedableWorldEventCode(code)).toBe(false)
        expect(polarityOf(code)).toBe('favourable')
      }
      expect(polarityOf('radioactive_storm')).toBe('harmful')
      expect(polarityOf('mist')).toBe('harmful')
      expect(polarityOf('merchant_caravan')).toBeNull()
      expect(isSeedableWorldEventCode('mist')).toBe(true)
      expect(DRIFT_SPEED_CELLS_PER_GAME_HOUR).toMatchObject({
        fertile_rain: 4,
        clear_sky: 3,
        tailwind: 8,
      })
      expect([
        MAX_ACTIVE_ENVIRONMENT,
        MAX_ACTIVE_HARMFUL,
        MAX_ACTIVE_FAVOURABLE,
        MAX_ACTIVE_NON_STORY,
      ]).toEqual([
        3,
        2,
        2,
        5,
      ])
    })

    it('has the calendar rows of the spec', () => {
      expect(WORLD_EVENT_CALENDAR.fertile_rain).toEqual({
        interval_ms: 5 * DAY,
        jitter_ms: DAY,
        duration_ms: 10 * HOUR,
        min_duration_ms: 6 * HOUR,
        max_duration_ms: 16 * HOUR,
        announce_lead_ms: 2 * HOUR,
        first_after_anchor_ms: DAY,
      })
      expect(WORLD_EVENT_CALENDAR.clear_sky.first_after_anchor_ms).toBe(2 * DAY)
      expect(WORLD_EVENT_CALENDAR.tailwind).toMatchObject({
        interval_ms: 6 * DAY,
        jitter_ms: 1.5 * DAY,
        duration_ms: 8 * HOUR,
        announce_lead_ms: HOUR,
        first_after_anchor_ms: 3 * DAY,
      })
    })

    it('the game time scale divides the first delay of a new code', () => {
      const at = (scale: number) => planNextStart({
        code: 'tailwind',
        previous_starts_at: null,
        anchor_at: START,
        now: START,
        scale,
      }).starts_at - START
      expect(at(10)).toBeLessThan(at(1) / 5)
    })
  })

  describe('aim weight', () => {
    // A row along the east–west axis (9 settlements) and one along the north–south axis (7).
    const east_west = Array.from({ length: 9 }, (_, index) => ({
      x: 150 + index * 12,
      y: 200,
    }))
    const north_south = Array.from({ length: 7 }, (_, index) => ({
      x: 200,
      y: 150 + index * 12,
    }))
    const plan = (settlements: { x: number, y: number, weight?: number }[]) => planTrack({
      heart: {
        x: 200,
        y: 200,
      },
      radius: 16,
      base_speed: 5,
      window: {
        announce_at: START - HOUR,
        starts_at: START,
        ends_at: START + 12 * HOUR,
      },
      hour_ms: HOUR,
      scale: 1,
      settlements,
      taken: [],
      seed: 'rain-1',
    })
    const axisOf = (track: ReturnType<typeof plan>) => (track?.drift.heading ?? 0) % 180

    it('settlements swept recently count for half: the heading turns to the others', () => {
      const unweighted = plan([
        ...east_west,
        ...north_south,
      ])
      expect(Math.abs(axisOf(unweighted) - 90)).toBeLessThanOrEqual(22.5)
      const weighted = plan([
        ...east_west.map(cell => ({
          ...cell,
          weight: 0.5,
        })),
        ...north_south,
      ])
      // Closer to the north–south axis than to the east–west one.
      const axis = axisOf(weighted)
      expect(Math.min(axis, 180 - axis)).toBeLessThan(Math.abs(axis - 90))
    })
  })

  describe('Ensemencement rules', () => {
    it('radius 1 at Météorologie 1, 2 from level 2, 0 when locked', () => {
      expect([
        0,
        1,
        2,
        3,
        4,
      ].map(clearingRadius)).toEqual([
        0,
        1,
        2,
        2,
        2,
      ])
    })

    it('costs one game hour of the target\'s base production, half for a mist, × 0.75 at level 3, never under the minima', () => {
      const hourly = {
        plastic: 3600,
        mushroom: 1800.2,
        plasma: 180,
      }
      expect(clearingCost({
        hourly,
        code: 'radioactive_storm',
        meteorology_level: 2,
      })).toEqual({
        plastic: 3600,
        mushroom: 1801,
        plasma: 180,
      })
      expect(clearingCost({
        hourly,
        code: 'mist',
        meteorology_level: 1,
      })).toEqual({
        plastic: 1800,
        mushroom: 901,
        plasma: 90,
      })
      expect(clearingCost({
        hourly,
        code: 'radioactive_storm',
        meteorology_level: 3,
      })).toEqual({
        plastic: 2700,
        mushroom: 1351,
        plasma: 135,
      })
      expect(clearingCost({
        hourly: {
          plastic: 10,
          mushroom: 0,
          plasma: 1,
        },
        code: 'mist',
        meteorology_level: 3,
      })).toEqual({
        plastic: 300,
        mushroom: 300,
        plasma: 30,
      })
    })

    it('a target is seedable when the cloud covers it now or within the lead; the Trouée ends with the window, 8 h or the event', () => {
      expect(isCoveredSoon(null, START, HOUR)).toBe(false)
      expect(isCoveredSoon({
        from: START - HOUR,
        to: START + HOUR,
      }, START, HOUR)).toBe(true)
      expect(isCoveredSoon({
        from: START + HOUR,
        to: START + 3 * HOUR,
      }, START, HOUR)).toBe(true)
      expect(isCoveredSoon({
        from: START + HOUR + 1,
        to: START + 3 * HOUR,
      }, START, HOUR)).toBe(false)
      expect(isCoveredSoon({
        from: START - 2 * HOUR,
        to: START,
      }, START, HOUR)).toBe(false)
      const ends = (to: number, event_ends_at: number) => clearingEndsAt({
        window: {
          from: START,
          to,
        },
        now: START,
        max_duration_ms: 8 * HOUR,
        event_ends_at,
      })
      expect(ends(START + 3 * HOUR, START + 12 * HOUR)).toBe(START + 3 * HOUR)
      expect(ends(START + 11 * HOUR, START + 12 * HOUR)).toBe(START + 8 * HOUR)
      expect(ends(START + 11 * HOUR, START + 5 * HOUR)).toBe(START + 5 * HOUR)
    })
  })

  describe('Coupole antiradiations and Météorologie', () => {
    it('the Coupole: max level 5, inside the level cap, Architecture 4 and Météorologie 1, ×2 per level', () => {
      expect(BUILDING_MAX_LEVEL[BuildingCode.RADIATION_DOME]).toBe(5)
      expect(isOutsideLevelCap(BuildingCode.RADIATION_DOME)).toBe(false)
      expect(BuildingRequirement[BuildingCode.RADIATION_DOME].technologies).toEqual([
        {
          code: TechnologyCode.ARCHITECTURE,
          level: 4,
        },
        {
          code: TechnologyCode.METEOROLOGY,
          level: 1,
        },
      ])
      const level = (n: number) => PricingService.getBuildingLevelCost({
        code: BuildingCode.RADIATION_DOME,
        level: n,
        architecture_level: 0,
      })
      expect(level(1).resource).toMatchObject({
        plastic: 6000,
        mushroom: 6000,
        plasma: 600,
      })
      expect(level(5).resource).toMatchObject({
        plastic: 96_000,
        mushroom: 96_000,
        plasma: 9600,
      })
    })

    it('Météorologie: max level 3 next to the unchanged guild maxima, research lab 4, ×2.5 per level', () => {
      expect(TECHNOLOGY_MAX_LEVEL[TechnologyCode.METEOROLOGY]).toBe(3)
      expect(TECHNOLOGY_MAX_LEVEL[TechnologyCode.SCHOLARS_REVERSE]).toBe(GUILD_MAX_LEVEL[TechnologyCode.SCHOLARS_REVERSE])
      expect(TECHNOLOGY_MAX_LEVEL[TechnologyCode.ARCHITECTURE]).toBeUndefined()
      expect(TechnologyRequirement[TechnologyCode.METEOROLOGY].buildings).toEqual([
        {
          code: BuildingCode.RESEARCH_LAB,
          level: 4,
        },
      ])
      const level = (n: number) => PricingService.getTechnologyLevelCost({
        code: TechnologyCode.METEOROLOGY,
        level: n,
        research_lab_level: 0,
      })
      expect(level(1).resource).toMatchObject({
        plastic: 8000,
        mushroom: 8000,
        plasma: 1000,
      })
      expect(level(3).resource).toMatchObject({
        plastic: 50_000,
        mushroom: 50_000,
        plasma: 6250,
      })
    })
  })

  describe('announcements', () => {
    const context = (code: 'fertile_rain' | 'clear_sky' | 'tailwind', heading: number | null) => ({
      code,
      now: START,
      starts_at: START + 2 * HOUR,
      point: null,
      region_center: {
        x: 42,
        y: 57,
      },
      heading,
    })

    it('announces and starts each Embellie with its direction, or around its place when static', () => {
      expect(announcedMessage(context('fertile_rain', 90))).toBe('[Annonce] Des nuages de pluie claire se forment près de (42, 57) et dériveront vers l\'est.')
      expect(announcedMessage(context('clear_sky', 180))).toBe('[Annonce] La couche de poussière s\'amincit près de (42, 57) : une éclaircie dérivera vers le sud.')
      expect(announcedMessage(context('tailwind', 270))).toBe('[Annonce] Un vent porteur se lève près de (42, 57) et soufflera vers l\'ouest.')
      expect(startedMessage(context('fertile_rain', 90))).toBe('Une pluie fertile tombe sur (42, 57) et dérive vers l\'est.')
      expect(startedMessage(context('clear_sky', 180))).toBe('Le ciel se dégage au-dessus de (42, 57) ; l\'éclaircie dérive vers le sud.')
      expect(startedMessage(context('tailwind', 270))).toBe('Le vent porteur souffle sur (42, 57) vers l\'ouest.')
      expect(startedMessage(context('fertile_rain', null))).toBe('Une pluie fertile tombe sur (42, 57).')
      expect(startedMessage(context('clear_sky', null))).toBe('Le ciel se dégage au-dessus de (42, 57).')
      expect(startedMessage(context('tailwind', null))).toBe('Le vent porteur souffle sur (42, 57).')
      expect(announcedMessage(context('fertile_rain', null))).toBe('[Annonce] Une pluie fertile va tomber autour de (42, 57).')
      expect(announcedMessage(context('clear_sky', null))).toBe('[Annonce] La couche de poussière s\'amincit au-dessus de (42, 57).')
      expect(announcedMessage(context('tailwind', null))).toBe('[Annonce] Un vent porteur va se lever autour de (42, 57).')
      expect(finishedMessage({ code: 'fertile_rain' })).toBe('La pluie fertile a cessé.')
      expect(finishedMessage({ code: 'clear_sky' })).toBe('Les nuages se sont refermés.')
      expect(finishedMessage({ code: 'tailwind' })).toBe('Le vent porteur est retombé.')
    })
  })
})
