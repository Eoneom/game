import { TERRAFORM_COEFFICIENT_CAP } from '#core/terraform/constant'
import type { CellImprovement } from '#core/terraform/type'
import type { Resource } from '#shared/resource'

/** A cell never improved (slice 060). */
export const NO_IMPROVEMENT: CellImprovement = {
  plastic: 0,
  mushroom: 0,
  water: 0,
  solar: 0,
}

/**
 * `min(3.5, base + bonus)`, to 4 decimals (no float noise such as 0.7979999…); an unimproved cell (or a base above
 * the cap, never generated) keeps its base.
 */
export const effectiveCoefficient = (base: number, bonus: number): number => {
  if (bonus <= 0 || base >= TERRAFORM_COEFFICIENT_CAP) {
    return base
  }
  return Math.min(TERRAFORM_COEFFICIENT_CAP, Math.round((base + bonus) * 10_000) / 10_000)
}

/** Effective coefficients of a cell from its base ones and its improvement; plasma stays as it is. */
export const effectiveCoefficients = (
  base: { resource_coefficient: Resource, solar_coefficient: number },
  improvement: CellImprovement
): { resource_coefficient: Resource, solar_coefficient: number } => ({
  resource_coefficient: {
    plastic: effectiveCoefficient(base.resource_coefficient.plastic, improvement.plastic),
    mushroom: effectiveCoefficient(base.resource_coefficient.mushroom, improvement.mushroom),
    plasma: base.resource_coefficient.plasma,
    water: effectiveCoefficient(base.resource_coefficient.water, improvement.water),
  },
  solar_coefficient: effectiveCoefficient(base.solar_coefficient, improvement.solar),
})
