import type { FactionCode } from '#core/faction/constant/code'
import { FactionService } from '#core/faction/service'
import { TechnologyCode } from '#core/technology/constant/code'
import { TechnologyService } from '#core/technology/service'
import type { Resource } from '#shared/resource'

/** Technology levels by code; a code without a row is level 0. */
export type TechnologyLevels = Partial<Record<TechnologyCode, number>>

export const technologyLevel = (levels: TechnologyLevels, code: TechnologyCode): number => levels[code] ?? 0

export const multiply = (left: Resource, right: Resource): Resource => ({
  plastic: left.plastic * right.plastic,
  mushroom: left.mushroom * right.mushroom,
  plasma: left.plasma * right.plasma,
  water: left.water * right.water,
})

export const uniform = (value: number): Resource => ({
  plastic: value,
  mushroom: value,
  plasma: value,
  water: value,
})

export const NEUTRAL_RESOURCE_MULTIPLIER: Resource = uniform(1)

/** Rates rounded to the cent, as the earnings of a city are shown and gathered. */
export const roundToCent = (rates: Resource): Resource => ({
  plastic: Math.round(rates.plastic * 100) / 100,
  mushroom: Math.round(rates.mushroom * 100) / 100,
  plasma: Math.round(rates.plasma * 100) / 100,
  water: Math.round(rates.water * 100) / 100,
})

/** `advanced_recycling` / `agronomy` / `plasma_containment` multipliers (slice 027). */
export const productionTechnologyMultipliers = (levels: TechnologyLevels): Resource => TechnologyService.getProductionMultipliers({
  advanced_recycling_level: technologyLevel(levels, TechnologyCode.ADVANCED_RECYCLING),
  agronomy_level: technologyLevel(levels, TechnologyCode.AGRONOMY),
  plasma_containment_level: technologyLevel(levels, TechnologyCode.PLASMA_CONTAINMENT),
})

/**
 * The owner's faction production modifier (slice 036), applied on top of the Économie multipliers. The Marchands boost
 * multiplies water production and is shown with it (slice 056).
 */
export const productionFactionMultipliers = ({
  faction_code,
  guild_water_production,
}: {
  faction_code: FactionCode
  guild_water_production: number
}): Resource => {
  const faction = FactionService.getProductionMultipliers(faction_code)
  return guild_water_production === 1
    ? faction
    : {
      ...faction,
      water: faction.water * guild_water_production,
    }
}

/** The breakdown line of a world event over a place (slice 053 « Tempête radioactive »), `null` outside any storm. */
export const productionWorldEvent = (storm_multiplier: number): { code: 'radioactive_storm', multiplier: number } | null => storm_multiplier === 1
  ? null
  : {
    code: 'radioactive_storm',
    multiplier: storm_multiplier,
  }
