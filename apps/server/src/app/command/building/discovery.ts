import { hasRelicClue } from '#app/query/journal/relic-clue'
import { needsRelicClue } from '#core/building/discovery'
import { BuildingError } from '#core/building/error'
import type { BuildingCode } from '#core/building/constant/code'

/** Slice 050 « Discovery »: refuses a Reliquaire not built yet while the player has no relic clue (slice 059). */
export async function assertBuildingDiscovered({
  player_id,
  building,
}: { player_id: string, building: { code: BuildingCode, level: number } }): Promise<void> {
  if (needsRelicClue(building) && !await hasRelicClue({ player_id })) {
    throw new Error(BuildingError.RELIQUARY_UNDISCOVERED)
  }
}
