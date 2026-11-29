import {
  TERRAFORM_COEFFICIENT_CAP,
  TERRAFORM_DURATION_MS,
} from '#core/terraform/constant'
import { TerraformError } from '#core/terraform/error'
import { TerraformService } from '#core/terraform/service'
import { TroopCode } from '#core/troop/constant/code'
import { CellEntity } from '#core/world/cell/entity'
import { Terrain } from '#core/world/value/terrain'
import { scaleGameDurationMs } from '#shared/game-time-scale'

const cell = (improvement?: { plastic?: number, mushroom?: number, water?: number, solar?: number }) => CellEntity.create({
  id: 'cell',
  coordinates: {
    x: 1,
    y: 1,
  },
  terrain: Terrain.PLAIN,
  resource_coefficient: {
    plastic: 0.5,
    mushroom: 1.234,
    plasma: 1,
    water: 2,
  },
  solar_coefficient: 0.8,
  improvement: improvement
    ? {
      plastic: 0,
      mushroom: 0,
      water: 0,
      solar: 0,
      ...improvement,
    }
    : undefined,
})

describe('TerraformService (slice 060)', () => {
  describe('effective coefficients', () => {
    it('keeps the terrain coefficients of a cell never improved', () => {
      const plain = cell()
      expect(plain.resource_coefficient).toEqual({
        plastic: 0.5,
        mushroom: 1.234,
        plasma: 1,
        water: 2,
      })
      expect(plain.solar_coefficient).toBe(0.8)
    })

    it('adds the bonus to the base, never above 3.5, and keeps the base and the bonus apart', () => {
      const improved = cell({
        plastic: 0.3,
        water: 2.5,
        solar: 0.1,
      })
      expect(improved.resource_coefficient.plastic).toBeCloseTo(0.8)
      expect(improved.resource_coefficient.water).toBe(TERRAFORM_COEFFICIENT_CAP)
      expect(improved.resource_coefficient.plasma).toBe(1)
      expect(improved.solar_coefficient).toBeCloseTo(0.9)
      expect(improved.base_resource_coefficient.water).toBe(2)
      expect(improved.base_solar_coefficient).toBe(0.8)
      expect(improved.improvement.water).toBe(2.5)
    })
  })

  describe('cap', () => {
    it('has no limit of its own on the bonus: runs add up until the effective value reaches 3.5', () => {
      let bonus = 0
      let runs = 0
      while (!TerraformService.isCapReached(0.5, bonus)) {
        bonus = TerraformService.nextBonus({
          base: 0.5,
          bonus,
          tier: 'small',
        })
        runs += 1
      }
      // 0.5 → 3.5 in 60 small runs (§2).
      expect(runs).toBe(60)
      expect(TerraformService.effectiveCoefficient(0.5, bonus)).toBe(3.5)
    })

    it('adds only what is left near the cap, then refuses further runs', () => {
      expect(TerraformService.appliedGain({
        base: 3.2,
        bonus: 0.15,
        tier: 'large',
      })).toBeCloseTo(0.15)
      expect(TerraformService.nextBonus({
        base: 3.2,
        bonus: 0.15,
        tier: 'large',
      })).toBe(0.3)
      expect(() => TerraformService.assertBelowCap(3.2, 0.3)).toThrow(TerraformError.CAP_REACHED)
    })

    it('lands exactly on 3.5 when the base has more decimals than the bonus', () => {
      const bonus = TerraformService.nextBonus({
        base: 1.234,
        bonus: 2.2,
        tier: 'large',
      })
      expect(bonus).toBe(2.27)
      expect(TerraformService.effectiveCoefficient(1.234, bonus)).toBe(3.5)
      expect(TerraformService.isCapReached(1.234, bonus)).toBe(true)
    })
  })

  describe('tiers', () => {
    it('opens the tiers at station levels 1, 4 and 8', () => {
      expect(TerraformService.isTierUnlocked({
        tier: 'small',
        station_level: 0,
      })).toBe(false)
      expect(TerraformService.isTierUnlocked({
        tier: 'small',
        station_level: 1,
      })).toBe(true)
      expect(TerraformService.isTierUnlocked({
        tier: 'standard',
        station_level: 3,
      })).toBe(false)
      expect(TerraformService.isTierUnlocked({
        tier: 'standard',
        station_level: 4,
      })).toBe(true)
      expect(() => TerraformService.assertTierUnlocked({
        tier: 'large',
        station_level: 7,
      })).toThrow(TerraformError.STATION_LEVEL)
    })

    it('costs the same for every repeat, plasma first, and water only on the aquifer track', () => {
      expect(TerraformService.cost({
        tier: 'small',
        resource: 'mushroom',
      })).toEqual({
        plastic: 30_000,
        mushroom: 30_000,
        plasma: 15_000,
        water: 0,
      })
      expect(TerraformService.cost({
        tier: 'large',
        resource: 'water',
      })).toEqual({
        plastic: 480_000,
        mushroom: 480_000,
        plasma: 240_000,
        water: 120_000,
      })
      expect(TerraformService.gain('standard')).toBe(0.1)
    })

    it('refunds 80 % of a cancelled project', () => {
      expect(TerraformService.refund(TerraformService.cost({
        tier: 'standard',
        resource: 'water',
      }))).toEqual({
        plastic: 96_000,
        mushroom: 96_000,
        plasma: 48_000,
        water: 24_000,
      })
    })

    it('takes 24 h for every tier, 5 % less per station level above 8, halved with an engineer', () => {
      expect(TerraformService.durationMs({ station_level: 1 })).toBe(scaleGameDurationMs(TERRAFORM_DURATION_MS))
      expect(TerraformService.durationMs({ station_level: 8 })).toBe(scaleGameDurationMs(TERRAFORM_DURATION_MS))
      expect(TerraformService.durationMs({ station_level: 9 })).toBe(scaleGameDurationMs(TERRAFORM_DURATION_MS * 0.95))
      expect(TerraformService.durationMs({ station_level: 10 })).toBe(scaleGameDurationMs(TERRAFORM_DURATION_MS * 0.9))
      expect(TerraformService.durationMs({
        station_level: 10,
        engineer: true,
      })).toBe(scaleGameDurationMs(TERRAFORM_DURATION_MS * 0.45))
    })

    it('maps tracks and outpost types to their resource; outposts improve plastic and mushroom only', () => {
      expect(TerraformService.trackResource('soil')).toBe('mushroom')
      expect(TerraformService.trackResource('aquifer')).toBe('water')
      expect(TerraformService.trackResource('deep_salvage')).toBe('plastic')
      expect(TerraformService.trackResource('mirrors')).toBe('solar')
      expect(TerraformService.typeResource('mycelium_beds')).toBe('mushroom')
      expect(TerraformService.typeResource('deep_drill')).toBe('plastic')
      expect(() => TerraformService.assertOutpostType('aquifer')).toThrow(TerraformError.INVALID_TYPE)
      expect(() => TerraformService.assertOutpostType('mirrors')).toThrow(TerraformError.INVALID_TYPE)
      expect(() => TerraformService.assertTrack('plasma')).toThrow(TerraformError.INVALID_TRACK)
      expect(() => TerraformService.assertTier('huge')).toThrow(TerraformError.INVALID_TIER)
    })
  })

  describe('carriers', () => {
    it('loads the biggest carriers first, as few as the cargo needs (transport weights of 035)', () => {
      // Small tier: 30 000 + 30 000 + 15 000 × 100 = 1 560 000.
      const load = 1_560_000
      expect(TerraformService.pickCarriers({
        load,
        available: [
          {
            code: TroopCode.HAULERS_MEGAHAULER,
            count: 0,
          },
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 500,
          },
          {
            code: TroopCode.BUILDERS_ENGINEER,
            count: 3,
          },
        ],
      })).toEqual([
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 156,
        },
      ])
    })

    it('never picks the « Caravane blindée » and refuses when the city has not enough capacity', () => {
      expect(() => TerraformService.pickCarriers({
        load: 1_560_000,
        available: [
          {
            code: TroopCode.MERCHANTS_CARAVAN,
            count: 1000,
          },
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 155,
          },
        ],
      })).toThrow(TerraformError.NOT_ENOUGH_CARRIERS)
    })

    it('applies the faction capacity bonus', () => {
      expect(TerraformService.pickCarriers({
        load: 1_100_000,
        available: [
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 100,
          },
        ],
        carrier_capacity_multiplier: 1.1,
      })).toEqual([
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 100,
        },
      ])
    })
  })
})
