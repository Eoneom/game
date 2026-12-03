import type { ResourceRoutePort } from '#app/port/resource-route'
import type { CarrierReservation } from '#core/exchange/type'

/** No route anywhere (specs that do not test slice 061). */
export class NeutralResourceRoutePort implements ResourceRoutePort {
  async reservedCarriers(): Promise<CarrierReservation[]> {
    return []
  }

  async onTripArrived(): Promise<void> {
    return undefined
  }

  async onTripHome(): Promise<void> {
    return undefined
  }

  async onSettlementBattle(): Promise<void> {
    return undefined
  }

  async onTripDiverted(): Promise<void> {
    return undefined
  }

  async onTripLosses(): Promise<void> {
    return undefined
  }

  async onAllianceSplit(): Promise<void> {
    return undefined
  }

  async onOutpostSettled(): Promise<void> {
    return undefined
  }
}
