/** Relative imports only: re-exported by the API client. */
import { GUILD_MAX_LEVEL } from '../../guild/constant/exclusive'
import { TechnologyCode } from './code'

/** « Météorologie » (slice 076 §5.1): level 1 radius 1, level 2 radius 2, level 3 cost × 0.75. */
export const METEOROLOGY_MAX_LEVEL = 3

/**
 * Technologies with a maximum level (slices 056 / 076): the guild exclusives and Météorologie; every other
 * technology has none.
 */
export const TECHNOLOGY_MAX_LEVEL: Partial<Record<TechnologyCode, number>> = {
  ...Object.fromEntries(Object.values(TechnologyCode)
    .filter(code => GUILD_MAX_LEVEL[code] !== undefined)
    .map(code => [
      code,
      GUILD_MAX_LEVEL[code],
    ])),
  [TechnologyCode.METEOROLOGY]: METEOROLOGY_MAX_LEVEL,
}
