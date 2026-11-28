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

type CellEntityProps = BaseEntity & {
  coordinates: Coordinates
  /** Landscape of the cell (slice 055 §2). */
  terrain: Terrain
  /** 0–255; defaults to 100 (low land). */
  altitude?: number
  /** `Feature` bit flags; defaults to none. */
  features?: number
  resource_coefficient: Resource
  solar_coefficient: number
}

export class CellEntity extends BaseEntity {
  readonly coordinates: Coordinates
  readonly terrain: Terrain
  readonly altitude: number
  readonly features: number
  readonly resource_coefficient: Resource
  readonly solar_coefficient: number

  private constructor({
    id,
    coordinates,
    terrain,
    altitude = 100,
    features = 0,
    resource_coefficient,
    solar_coefficient,
  }: CellEntityProps) {
    super({ id })

    this.coordinates = coordinates
    this.terrain = terrain
    this.altitude = altitude
    this.features = features
    this.resource_coefficient = resource_coefficient
    this.solar_coefficient = solar_coefficient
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
