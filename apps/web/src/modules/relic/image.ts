import type { RelicCode } from '@eoneom/api-client'

/**
 * Placeholder art of the relics (slice 047 conventions): existing pictures stand in until the `/relics/<code>.png`
 * briefs of slice 051 §9 are drawn (follow-up of slice 050).
 */
const RELIC_PLACEHOLDER_ART: Record<RelicCode, string> = {
  mother_compass: '/technologies/outpost_logistics.png',
  strain_heart: '/technologies/replication_catalyst.png',
  rampart_key: '/technologies/architecture.png',
  first_ash_censer: '/troops/pyre_pilgrim.png',
  ostrel_prism: '/technologies/photovoltaic_optimization.png',
  varga_eye: '/technologies/outpost_expansion.png',
}

export const relicImageSrc = (code: RelicCode): string => RELIC_PLACEHOLDER_ART[code] ?? '/technologies/outpost_logistics.png'
