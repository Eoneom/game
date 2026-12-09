import type { FactionCode } from '#core/faction/constant/code'
import { FactionService } from '#core/faction/service'
import { TechnologyCode } from '#core/technology/constant/code'
import { TechnologyService } from '#core/technology/service'
import type { Resource } from '#shared/resource'
import {
  RADIATION_DOME_MAX_LEVEL,
  RADIATION_DOME_STEP,
} from '#core/building/constant/radiation-dome'
import type { WorldEventCode } from '#core/world-event/constant/code'
import {
  CLEAR_SKY_SOLAR_MULTIPLIER,
  FAVOURABLE_RESOURCE_MULTIPLIERS,
  STORM_PRODUCTION_MULTIPLIER,
} from '#core/world-event/constant/rules'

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

/**
 * The world events over a place at the instant read (slices 053, 071, 076): whether a storm covers it, the product of
 * the covering Embellies' resource multipliers, the clear sky's solar factor and the covering codes (breakdown lines).
 * A Trouée lifts its event from this read (the modifier cache).
 */
export type WorldEventProductionModifiers = {
  storm: boolean
  resource: Resource
  solar: number
  codes: WorldEventCode[]
}

export const NEUTRAL_WORLD_EVENT_MODIFIERS: WorldEventProductionModifiers = {
  storm: false,
  resource: NEUTRAL_RESOURCE_MULTIPLIER,
  solar: 1,
  codes: [],
}

/** One breakdown line per covering event (slice 076): its effective multipliers, the clear sky's solar factor, the dome. */
export type ProductionWorldEventLine = {
  code: WorldEventCode
  multipliers: Partial<Resource>
  solar_multiplier?: number
  dome_level?: number
}

/** The storm's production multiplier of a place: 0.70, + 0.04 per Coupole level in a city (slice 076 §3.2); 1 outside. */
export const stormProductionMultiplier = (storm: boolean, dome_level = 0): number => storm
  ? STORM_PRODUCTION_MULTIPLIER + RADIATION_DOME_STEP * Math.max(0, Math.min(dome_level, RADIATION_DOME_MAX_LEVEL))
  : 1

/** Faction-free world event multiplier per resource: `uniform(storm) × resource` (stacked clouds multiply, §3.4). */
export const worldEventResourceMultiplier = (modifiers: WorldEventProductionModifiers, dome_level = 0): Resource => multiply(uniform(stormProductionMultiplier(modifiers.storm, dome_level)), modifiers.resource)

const RESOURCES: (keyof Resource)[] = [
  'plastic',
  'mushroom',
  'plasma',
  'water',
]

/**
 * The breakdown lines of a place (slice 076): the storm with its effective multiplier on all four resources (and the
 * city's dome level), each Embellie with its own multipliers. `resources` keeps only what the place produces (an
 * outpost: plastic and mushroom; a line left empty is dropped); `solar` false drops the clear sky's energy factor.
 */
export const productionWorldEvents = (
  modifiers: WorldEventProductionModifiers,
  {
    dome_level,
    resources = RESOURCES,
    solar = true,
  }: { dome_level?: number, resources?: (keyof Resource)[], solar?: boolean } = {}
): ProductionWorldEventLine[] => {
  const lines: ProductionWorldEventLine[] = []
  for (const code of modifiers.codes) {
    if (code === 'radioactive_storm') {
      const multiplier = stormProductionMultiplier(true, dome_level)
      lines.push({
        code,
        multipliers: Object.fromEntries(resources.map(resource => [
          resource,
          multiplier,
        ])),
        ...(dome_level !== undefined ? { dome_level } : {}),
      })
      continue
    }
    if (code !== 'fertile_rain' && code !== 'clear_sky' && code !== 'tailwind') {
      continue
    }
    const multipliers = Object.fromEntries(Object.entries(FAVOURABLE_RESOURCE_MULTIPLIERS[code])
      .filter(([ resource ]) => resources.includes(resource as keyof Resource)))
    const solar_multiplier = solar && code === 'clear_sky' ? CLEAR_SKY_SOLAR_MULTIPLIER : undefined
    if (Object.keys(multipliers).length === 0 && solar_multiplier === undefined) {
      continue
    }
    lines.push({
      code,
      multipliers,
      ...(solar_multiplier !== undefined ? { solar_multiplier } : {}),
    })
  }
  return lines
}
