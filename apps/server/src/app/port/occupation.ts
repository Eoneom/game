import type {
  OccupationMapMark,
  SettlementRef,
} from '#app/port/repository/occupation'
import type { Occupation } from '#core/occupation/entity'
import type {
  OccupationView,
  PlaceOccupationView,
} from '#core/occupation/view'
import type { TroopCode } from '#core/troop/constant/code'
import type { Resource } from '#shared/resource'

/** One occupied place of a gathering pulse: its open occupation, what it produced this pulse and its rates. */
export interface TributeEntry {
  occupation: Occupation
  produced: Resource
  earnings_per_second: Resource
}

/**
 * What earlier slices ask the occupation rules of slice 070: the militia of a battle, the répit, the owner's
 * restrictions, the tribute of a gathering tick and the arrivals on an occupied place. Specs that do not test it bind a
 * neutral adapter: no militia, no occupation anywhere.
 */
export interface OccupationPort {
  /** The open occupation of a place. */
  openAt(place: SettlementRef): Promise<Occupation | null>
  /** The open occupation on a cell. */
  openOnCell(cell_id: string): Promise<Occupation | null>
  /** Open occupations held by any of the players (vision, slice 064). */
  openByOccupiers(player_ids: string[]): Promise<Occupation[]>
  /** The player's occupied cities (relic effects suspended there). */
  occupiedCityIds(player_id: string): Promise<string[]>
  /** The occupied cities of any of these players, in one query (gathering pulse, slice 072). */
  occupiedCityIdsOf(player_ids: string[]): Promise<Set<string>>
  /** The open occupations of these places, in one query (gathering pulse, slice 072). */
  openAtPlaces(places: SettlementRef[]): Promise<Occupation[]>
  /** Current militia of a city or a permanent outpost (0 for a camp). */
  militiaFor(place: SettlementRef, at: number): Promise<number>
  /** Full militia of a city (from its development) or a permanent outpost; 0 for a camp. */
  fullMilitiaFor(place: SettlementRef): Promise<number>
  /** The place is in its répit. */
  isImmune(place: SettlementRef, at: number): Promise<boolean>
  /**
   * A movement arrives on an occupied place: the occupier's (and allies') troops join the garrison, the owner's (and
   * allies') combat units halt at the door. `true` when it was handled here.
   */
  onMovementArrival(args: { movement_id: string, at: number }): Promise<boolean>
  /** Troops of the player left the cell: a garrison without combat units ends the occupation (`abandoned`). */
  onTroopsLeft(args: { cell_id: string, player_id: string, at: number }): Promise<void>
  /**
   * Who leaves from an occupied cell: the occupier (any order, as from a post), an ally of the occupier (a recall), the
   * owner (combat units confined), or `null` when the cell is not occupied.
   */
  departureRole(args: { player_id: string, cell_id: string }): Promise<'occupier' | 'garrison_ally' | 'owner' | null>
  /** Resource multiplier of a recruitment batch (×2 for the owner's combat units in an occupied city). */
  recruitCostMultiplier(args: { city_id: string, troop_code: TroopCode }): Promise<number>
  /** The occupation block of a city or outpost read (militia, occupation, répit) as `viewer_id` sees it. */
  placeView(args: { place: SettlementRef, viewer_id: string, at: number }): Promise<PlaceOccupationView>
  /** The player's occupations as occupier and as owner (`GET /occupation`, the AI, slice 070 §8). */
  viewsFor(args: { player_id: string, at: number }): Promise<OccupationView[]>
  /** Occupier and répit of the settlements in a map viewport (only the occupied ones and those in their répit). */
  mapMarks(args: { places: SettlementRef[], at: number }): Promise<OccupationMapMark[]>
  /**
   * The tribute a gathering pulse gives the occupier of each occupied place, taken out of what it `produced`; every
   * changed tribute is written in one query. Returns what each stock gives up, by occupation id.
   */
  collectTributes(args: { entries: TributeEntry[], at: number }): Promise<Map<string, Resource>>
}
