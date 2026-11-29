import { BaseEntity } from '#core/type/base/entity'
import {
  isLivableTerrain,
  isOutpostAllowedTerrain,
  isPassableTerrain,
} from '#core/world/constant/terrain'
import {
  Feature,
  hasFeature,
} from '#core/world/value/feature'
import { Terrain } from '#core/world/value/terrain'
import { Coordinates } from '#core/world/value/coordinates'
import { Resource } from '#shared/resource'
import type { CellImprovement } from '#core/terraform/type'
import {
  NO_IMPROVEMENT,
  effectiveCoefficients,
} from '#core/terraform/coefficient'

type CellEntityProps = BaseEntity & {
  coordinates: Coordinates
  /** Landscape of the cell (slice 055 §2). */
  terrain: Terrain
  /** 0–255; defaults to 100 (low land). */
  altitude?: number
  /** `Feature` bit flags; defaults to none. */
  features?: number
  /** Base coefficients from the terrain (slice 055); the entity exposes the effective ones (slice 060). */
  resource_coefficient: Resource
  solar_coefficient: number
  /** Terraforming bonus per resource (slice 060); none by default. */
  improvement?: CellImprovement
}

export class CellEntity extends BaseEntity {
  readonly coordinates: Coordinates
  readonly terrain: Terrain
  readonly altitude: number
  readonly features: number
  /** Effective coefficients: `min(3.5, base + bonus)` (slice 060), what every consumer reads. */
  readonly resource_coefficient: Resource
  readonly solar_coefficient: number
  /** Coefficients generated from the terrain (slice 055), never changed. */
  readonly base_resource_coefficient: Resource
  readonly base_solar_coefficient: number
  readonly improvement: CellImprovement

  private constructor({
    id,
    coordinates,
    terrain,
    altitude = 100,
    features = 0,
    resource_coefficient,
    solar_coefficient,
    improvement = NO_IMPROVEMENT,
  }: CellEntityProps) {
    super({ id })

    this.coordinates = coordinates
    this.terrain = terrain
    this.altitude = altitude
    this.features = features
    this.base_resource_coefficient = resource_coefficient
    this.base_solar_coefficient = solar_coefficient
    this.improvement = improvement
    const effective = effectiveCoefficients({
      resource_coefficient,
      solar_coefficient,
    }, improvement)
    this.resource_coefficient = effective.resource_coefficient
    this.solar_coefficient = effective.solar_coefficient
  }

  static create(props: CellEntityProps): CellEntity {
    return new CellEntity(props)
  }

  hasFeature(feature: Feature): boolean {
    return hasFeature(this.features, feature)
  }

  /** Troops may cross it (slice 055 §4). */
  isPassable(): boolean {
    return isPassableTerrain(this.terrain)
  }

  /** A city may be founded here (slice 055 §5). */
  isLivable(): boolean {
    return isLivableTerrain(this.terrain)
  }

  /** An outpost or temporary camp may stand here (slice 055 §5). */
  allowsOutpost(): boolean {
    return isOutpostAllowedTerrain(this.terrain)
  }
}
