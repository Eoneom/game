import { Factory } from '#adapter/factory'
import type {
  OccupationPort,
  TributeEntry,
} from '#app/port/occupation'
import type {
  OccupationMapMark,
  SettlementRef,
} from '#app/port/repository/occupation'
import { OCCUPIED_RECRUIT_COST_MULTIPLIER } from '#core/occupation/constant'
import type { Occupation } from '#core/occupation/entity'
import type {
  OccupationView,
  PlaceOccupationView,
} from '#core/occupation/view'
import { CombatRole } from '#core/troop/constant/combat-role'
import { troop_characteristics } from '#core/troop/constant/characteristic'
import type { TroopCode } from '#core/troop/constant/code'
import type { Resource } from '#shared/resource'

/**
 * Occupation rules of slice 070 behind the port. The commands are loaded on first use: the factory imports this file,
 * and a static import would load the battle and report commands with it (and before a spec's module mocks).
 */
export class EngineOccupationPort implements OccupationPort {
  async openAt(place: SettlementRef): Promise<Occupation | null> {
    return Factory.getRepository().occupation.findOpenAt(place)
  }

  async openOnCell(cell_id: string): Promise<Occupation | null> {
    return Factory.getRepository().occupation.findOpenOnCell(cell_id)
  }

  async openByOccupiers(player_ids: string[]): Promise<Occupation[]> {
    return player_ids.length > 0 ? Factory.getRepository().occupation.listOpenByOccupiers(player_ids) : []
  }

  async occupiedCityIds(player_id: string): Promise<string[]> {
    const occupations = await Factory.getRepository().occupation.listOpenByOwner(player_id)
    return occupations.filter(occupation => occupation.location_kind === 'city').map(occupation => occupation.location_id)
  }

  async occupiedCityIdsOf(player_ids: string[]): Promise<Set<string>> {
    if (player_ids.length === 0) {
      return new Set()
    }
    const occupations = await Factory.getRepository().occupation.listOpenByOwners(player_ids)
    return new Set(occupations.filter(occupation => occupation.location_kind === 'city').map(occupation => occupation.location_id))
  }

  async openAtPlaces(places: SettlementRef[]): Promise<Occupation[]> {
    return places.length > 0 ? Factory.getRepository().occupation.listOpenAt(places) : []
  }

  async militiaFor(place: SettlementRef, at: number): Promise<number> {
    const { currentMilitiaOf } = await import('#app/command/occupation/shared')
    return (await currentMilitiaOf(place, at)).current
  }

  async isImmune(place: SettlementRef, at: number): Promise<boolean> {
    const state = await Factory.getRepository().occupation.getSettlementState(place)
    return state.immune_until !== null && state.immune_until > at
  }

  async onMovementArrival({
    movement_id,
    at,
  }: { movement_id: string, at: number }): Promise<boolean> {
    const movement = await Factory.getRepository().movement.getById(movement_id)
    const { handleOccupiedArrival } = await import('#app/command/occupation/arrival')
    return handleOccupiedArrival({
      movement,
      at,
    })
  }

  async onTroopsLeft(args: { cell_id: string, player_id: string, at: number }): Promise<void> {
    const { checkAbandoned } = await import('#app/command/occupation/end')
    await checkAbandoned(args)
  }

  async departureRole({
    player_id,
    cell_id,
  }: { player_id: string, cell_id: string }): Promise<'occupier' | 'garrison_ally' | 'owner' | null> {
    const occupation = await Factory.getRepository().occupation.findOpenOnCell(cell_id)
    if (!occupation) {
      return null
    }
    if (occupation.occupier_player_id === player_id) {
      return 'occupier'
    }
    if (occupation.owner_player_id === player_id) {
      return 'owner'
    }
    return 'garrison_ally'
  }

  async recruitCostMultiplier({
    city_id,
    troop_code,
  }: { city_id: string, troop_code: TroopCode }): Promise<number> {
    if (troop_characteristics[troop_code].combat_role !== CombatRole.COMBAT) {
      return 1
    }
    const occupation = await Factory.getRepository().occupation.findOpenAt({
      kind: 'city',
      id: city_id,
    })
    return occupation ? OCCUPIED_RECRUIT_COST_MULTIPLIER : 1
  }

  async mapMarks(args: { places: SettlementRef[], at: number }): Promise<OccupationMapMark[]> {
    return args.places.length > 0 ? Factory.getRepository().occupation.listMapMarks(args) : []
  }

  async fullMilitiaFor(place: SettlementRef): Promise<number> {
    const { fullMilitiaOf } = await import('#app/command/occupation/shared')
    return fullMilitiaOf(place)
  }

  async placeView(args: { place: SettlementRef, viewer_id: string, at: number }): Promise<PlaceOccupationView> {
    const { placeOccupationView } = await import('#app/query/occupation/view')
    return placeOccupationView(args)
  }

  async viewsFor(args: { player_id: string, at: number }): Promise<OccupationView[]> {
    const { listMyOccupations } = await import('#app/query/occupation/view')
    return listMyOccupations(args)
  }

  async collectTributes(args: { entries: TributeEntry[], at: number }): Promise<Map<string, Resource>> {
    const { collectTributes } = await import('#app/command/occupation/tribute')
    return collectTributes(args)
  }
}
