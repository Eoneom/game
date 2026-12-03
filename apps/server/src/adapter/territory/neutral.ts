import type { TerritoryPort } from '#app/port/territory'
import type { TerritoryCellWithSeat } from '#core/territory/type'

/** No territory (specs that do not test slice 065): nothing is claimed, settling is never refused, no passage. */
export class NeutralTerritoryPort implements TerritoryPort {
  async claimsAt(): Promise<Map<string, TerritoryCellWithSeat>> {
    return new Map()
  }

  async claimsInBounds(): Promise<TerritoryCellWithSeat[]> {
    return []
  }

  async assertMaySettle(): Promise<void> {
    return undefined
  }

  async onSettlementChanged(): Promise<void> {
    return undefined
  }

  async onCaptured(): Promise<void> {
    return undefined
  }

  async onHostileMovementCreated(): Promise<void> {
    return undefined
  }

  async onPostAppeared(): Promise<void> {
    return undefined
  }
}
