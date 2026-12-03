import { Factory } from '#adapter/factory'
import {
  territoryKey,
  type TerritoryCellRef,
  type TerritoryPort,
} from '#app/port/territory'
import {
  recomputeTerritory,
  transferTerritory,
} from '#app/command/territory/recompute'
import { scheduleTerritoryPassages } from '#app/command/territory/passage'
import { TerritoryError } from '#core/territory/error'
import { territoryRadius } from '#core/territory/service'
import type {
  TerritoryCellWithSeat,
  TerritoryLocationKind,
} from '#core/territory/type'
import type { MovementEntity } from '#core/troop/movement/entity'
import type { FieldPost } from '#core/troop/post/entity'
import type { Coordinates } from '#core/world/value/coordinates'

const resolveCell = async (ref: TerritoryCellRef): Promise<{ id: string | null, coordinates: Coordinates }> => {
  if ('coordinates' in ref) {
    return {
      id: null,
      coordinates: ref.coordinates,
    }
  }
  const cell = await Factory.getRepository().cell.getById(ref.cell_id)
  return {
    id: cell.id,
    coordinates: cell.coordinates,
  }
}

/** The territory of slice 065 behind the port. */
export class EngineTerritoryPort implements TerritoryPort {
  async claimsAt(cells: Coordinates[]): Promise<Map<string, TerritoryCellWithSeat>> {
    const rows = await Factory.getRepository().territory.listCellsAt(cells)
    return new Map(rows.map(row => [
      territoryKey(row),
      row,
    ]))
  }

  claimsInBounds(bounds: { min_x: number, max_x: number, min_y: number, max_y: number }): Promise<TerritoryCellWithSeat[]> {
    return Factory.getRepository().territory.listCellsInBounds(bounds)
  }

  async assertMaySettle({
    player_id,
    cell: ref,
    lock = false,
    allow_own_settlement = false,
  }: { player_id: string, cell: TerritoryCellRef, lock?: boolean, allow_own_settlement?: boolean }): Promise<void> {
    const repository = Factory.getRepository()
    if (lock) {
      await repository.territory.lock()
    }
    const cell = await resolveCell(ref)
    const [ claim ] = await repository.territory.listCellsAt([ cell.coordinates ])
    if (!claim || claim.player_id === player_id) {
      return
    }
    if (allow_own_settlement) {
      // An own camp set up before the land was claimed still takes the player's troops.
      const cell_id = cell.id ?? (await repository.cell.getCell({ coordinates: cell.coordinates })).id
      const [
        city,
        outpost,
      ] = await Promise.all([
        repository.city.searchByCell({ cell_id }),
        repository.outpost.searchByCell({ cell_id }),
      ])
      if (city?.isOwnedBy(player_id) || outpost?.isOwnedBy(player_id)) {
        return
      }
    }
    throw new Error(TerritoryError.CELL_CLAIMED)
  }

  async onSettlementChanged({
    cell: ref,
    kind,
    at,
  }: { cell: TerritoryCellRef, kind: TerritoryLocationKind, at: number }): Promise<void> {
    const cell = await resolveCell(ref)
    await recomputeTerritory({
      seat: cell.coordinates,
      radius: territoryRadius(kind),
      at,
    })
  }

  async onCaptured({
    cell: ref,
    ...args
  }: { kind: TerritoryLocationKind, location_id: string, player_id: string, cell: TerritoryCellRef, at: number }): Promise<void> {
    const cell = await resolveCell(ref)
    await transferTerritory({
      ...args,
      seat: cell.coordinates,
    })
  }

  async onPostAppeared(args: { post: FieldPost, at: number }): Promise<void> {
    // Loaded on first use: the factory imports this file (slice 068).
    const { alertPostAppeared } = await import('#app/command/territory/post-alert')
    await alertPostAppeared(args)
  }

  async onHostileMovementCreated({
    movement,
    at,
  }: { movement: MovementEntity, at: number }): Promise<void> {
    await scheduleTerritoryPassages({
      movement,
      at,
    })
  }
}
