import type { OccupationPort } from '#app/port/occupation'
import type {
  OccupationView,
  PlaceOccupationView,
} from '#core/occupation/view'
import type { Resource } from '#shared/resource'

/** No occupation and no militia (specs that do not test slice 070). */
export class NeutralOccupationPort implements OccupationPort {
  async openAt(): Promise<null> {
    return null
  }

  async openOnCell(): Promise<null> {
    return null
  }

  async openByOccupiers(): Promise<[]> {
    return []
  }

  async occupiedCityIds(): Promise<string[]> {
    return []
  }

  async occupiedCityIdsOf(): Promise<Set<string>> {
    return new Set()
  }

  async openAtPlaces(): Promise<[]> {
    return []
  }

  async militiaFor(): Promise<number> {
    return 0
  }

  async isImmune(): Promise<boolean> {
    return false
  }

  async onMovementArrival(): Promise<boolean> {
    return false
  }

  async onTroopsLeft(): Promise<void> {
    return undefined
  }

  async departureRole(): Promise<null> {
    return null
  }

  async recruitCostMultiplier(): Promise<number> {
    return 1
  }

  async fullMilitiaFor(): Promise<number> {
    return 0
  }

  async placeView(): Promise<PlaceOccupationView> {
    return {
      militia: {
        current: 0,
        full: 0,
        full_at: null,
      },
      occupation: null,
      occupation_immune_until: null,
    }
  }

  async viewsFor(): Promise<OccupationView[]> {
    return []
  }

  async mapMarks(): Promise<[]> {
    return []
  }

  async collectTributes(): Promise<Map<string, Resource>> {
    return new Map()
  }
}
