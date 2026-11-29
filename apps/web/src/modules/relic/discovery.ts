import { BuildingCode } from '@eoneom/api-client'

import { useJournal } from '#expedition/hooks'
import { useRelics } from '#relic/hooks'

/**
 * Whether the player has discovered something about relics (slice 050 « Discovery »): the clue that opens the
 * « Reliques » tab of the Journal (slice 059), or a relic copy held without a visible Journal — the server's rule.
 * The building catalogue does not need it: the server marks the Reliquaire `undiscovered` there.
 */
export const useRelicClue = (): boolean => {
  const { data: journal } = useJournal()
  const { data: relics } = useRelics()
  return Boolean(journal?.relics_tab) || (relics?.copies.length ?? 0) > 0
}

/** Building pickers outside the catalogue (guild forms) leave the Reliquaire out before a relic clue. */
export const isBuildingKnown = (code: BuildingCode, relicClue: boolean): boolean =>
  code !== BuildingCode.RELIQUARY || relicClue
