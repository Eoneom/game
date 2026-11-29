import { BuildingCode } from '#core/building/constant/code'

/**
 * Slice 050 « Discovery »: the Reliquaire exists for a player only once they have a relic clue (slice 059) — except
 * in a city where it already stands (level ≥ 1), which keeps it whatever happens.
 */
export const needsRelicClue = ({
  code,
  level,
}: { code: BuildingCode, level: number }): boolean => code === BuildingCode.RELIQUARY && level === 0
