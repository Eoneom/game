import { Factory } from '#adapter/factory'
import {
  onRouteAllianceSplit,
  onRouteOutpostSettled,
  onRouteSettlementBattle,
  onRouteTripArrived,
  onRouteTripDiverted,
  onRouteTripHome,
  onRouteTripLosses,
} from '#app/command/route/hooks'
import type { ResourceRoutePort } from '#app/port/resource-route'
import type { CarrierReservation } from '#core/exchange/type'

/** The resource routes of slice 061, as earlier slices see them. */
export class EngineResourceRoutePort implements ResourceRoutePort {
  async reservedCarriers(args: { cell_id: string, player_id: string, except_route_id?: string | null }): Promise<CarrierReservation[]> {
    return Factory.getRepository().resource_route.listReservedInCell(args)
  }

  async onTripArrived(args: Parameters<ResourceRoutePort['onTripArrived']>[0]): Promise<void> {
    return onRouteTripArrived(args)
  }

  async onTripHome(args: Parameters<ResourceRoutePort['onTripHome']>[0]): Promise<void> {
    return onRouteTripHome(args)
  }

  async onTripDiverted(args: Parameters<ResourceRoutePort['onTripDiverted']>[0]): Promise<void> {
    return onRouteTripDiverted(args)
  }

  async onTripLosses(args: Parameters<ResourceRoutePort['onTripLosses']>[0]): Promise<void> {
    return onRouteTripLosses(args)
  }

  async onSettlementBattle(args: Parameters<ResourceRoutePort['onSettlementBattle']>[0]): Promise<void> {
    return onRouteSettlementBattle(args)
  }

  async onAllianceSplit(args: Parameters<ResourceRoutePort['onAllianceSplit']>[0]): Promise<void> {
    return onRouteAllianceSplit(args)
  }

  async onOutpostSettled(args: Parameters<ResourceRoutePort['onOutpostSettled']>[0]): Promise<void> {
    return onRouteOutpostSettled(args)
  }
}
