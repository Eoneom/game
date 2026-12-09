import {
  SYSTEM_DEFICIT_HORIZON_HOURS,
  SYSTEM_DEFICIT_WEIGHT_MAX,
  SYSTEM_DEFICIT_WEIGHT_MIN,
} from '#core/player/system/constants'
import type { AiState } from '#core/player/system/goal/type'
import { gameHoursMs } from '#core/player/system/goal/roster'
import type { Resource } from '#shared/resource'

export type DeficitResource = 'plastic' | 'mushroom' | 'water' | 'solar'

/** Per resource: 0.2 when comfortable, up to 3 when it blocks the current goal (slice 058 §2, §4). */
export type AiDeficits = {
  weights: Record<DeficitResource, number>
  /** Need over the horizon minus stock and production over the horizon (> 0 = deficit). */
  shortfall: Resource
}

export const NEUTRAL_DEFICITS: AiDeficits = {
  weights: {
    plastic: 1,
    mushroom: 1,
    water: SYSTEM_DEFICIT_WEIGHT_MIN,
    solar: SYSTEM_DEFICIT_WEIGHT_MIN,
  },
  shortfall: {
    plastic: 0,
    mushroom: 0,
    plasma: 0,
    water: 0,
  },
}

const RESOURCE_KEYS = [
  'plastic',
  'mushroom',
  'plasma',
  'water',
] as const

/** Production of every city and permanent outpost over the horizon, real-time rates. */
function horizonProduction(state: AiState): Resource {
  const seconds = gameHoursMs(SYSTEM_DEFICIT_HORIZON_HOURS) / 1000
  const total: Resource = {
    plastic: 0,
    mushroom: 0,
    plasma: 0,
    water: 0,
  }
  for (const city of state.cities) {
    for (const key of RESOURCE_KEYS) {
      total[key] += city.production[key] * seconds
    }
  }
  return total
}

function totalStock(state: AiState): Resource {
  return state.cities.reduce((sum, city) => ({
    plastic: sum.plastic + city.stock.plastic,
    mushroom: sum.mushroom + city.stock.mushroom,
    plasma: sum.plasma + city.stock.plasma,
    water: sum.water + city.stock.water,
  }), {
    plastic: 0,
    mushroom: 0,
    plasma: 0,
    water: 0,
  })
}

/**
 * Deficits from the needs of the active goals (their next steps' costs over a 6 h horizon) against stock and
 * production. `blocking` lists the resources the top goal's next step is waiting for.
 */
export function computeDeficits({
  state,
  needs,
  blocking,
}: {
  state: AiState
  needs: Resource
  blocking: ReadonlySet<keyof Resource>
}): AiDeficits {
  const production = horizonProduction(state)
  const stock = totalStock(state)
  // Slice 077: the troop upkeep eats mushroom over the horizon too; production stays gross.
  const upkeep_need = (state.upkeep?.rate_per_hour ?? 0) * SYSTEM_DEFICIT_HORIZON_HOURS
  const all_needs: Resource = {
    ...needs,
    mushroom: needs.mushroom + upkeep_need,
  }
  const shortfall: Resource = {
    plastic: 0,
    mushroom: 0,
    plasma: 0,
    water: 0,
  }
  const weight = (key: keyof Resource): number => {
    shortfall[key] = Math.max(0, all_needs[key] - stock[key] - production[key])
    if (blocking.has(key)) {
      return SYSTEM_DEFICIT_WEIGHT_MAX
    }
    if (shortfall[key] <= 0 || all_needs[key] <= 0) {
      return SYSTEM_DEFICIT_WEIGHT_MIN
    }
    const ratio = Math.min(1, shortfall[key] / all_needs[key])
    return SYSTEM_DEFICIT_WEIGHT_MIN + (SYSTEM_DEFICIT_WEIGHT_MAX - SYSTEM_DEFICIT_WEIGHT_MIN) * ratio
  }
  const starving = state.cities.some(city => city.production_energy_ratio < 1)
  return {
    weights: {
      plastic: weight('plastic'),
      mushroom: weight('mushroom'),
      water: weight('water'),
      // Outposts gather no energy: solar only weighs when a city is short of it.
      solar: starving ? 1 : SYSTEM_DEFICIT_WEIGHT_MIN,
    },
    shortfall,
  }
}
