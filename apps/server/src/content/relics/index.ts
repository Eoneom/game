import type { RelicCode } from '#core/journal/constant/arc'
import { MOTHER_COMPASS } from '#content/relics/mother_compass'
import { STRAIN_HEART } from '#content/relics/strain_heart'
import { RAMPART_KEY } from '#content/relics/rampart_key'
import { FIRST_ASH_CENSER } from '#content/relics/first_ash_censer'
import { OSTREL_PRISM } from '#content/relics/ostrel_prism'
import { VARGA_EYE } from '#content/relics/varga_eye'
import type {
  RelicDefinition,
  RelicPowerDefinition,
} from '#content/relics/schema'

/** Registries of a relic content pack (slice 050), built once at import. */
export interface RelicContent {
  /** In content order (catalogue and « Résurgence » order). */
  relics: RelicDefinition[]
  by_code: Map<RelicCode, RelicDefinition>
  /** Power id → its relic and definition. */
  powers: Map<string, { relic: RelicDefinition, power: RelicPowerDefinition }>
}

export const buildRelicContent = (relics: RelicDefinition[]): RelicContent => {
  const powers = new Map<string, { relic: RelicDefinition, power: RelicPowerDefinition }>()
  for (const relic of relics) {
    for (const power of relic.powers) {
      powers.set(power.id, {
        relic,
        power,
      })
    }
  }
  return {
    relics,
    by_code: new Map(relics.map(relic => [
      relic.code,
      relic,
    ])),
    powers,
  }
}

/** The six relics of the first release (slice 051 §5). */
const RELICS: RelicDefinition[] = [
  MOTHER_COMPASS,
  STRAIN_HEART,
  RAMPART_KEY,
  FIRST_ASH_CENSER,
  OSTREL_PRISM,
  VARGA_EYE,
]

export const RELIC_CONTENT: RelicContent = buildRelicContent(RELICS)
