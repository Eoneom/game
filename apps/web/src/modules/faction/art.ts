import { FactionCode } from '@eoneom/api-client'

/**
 * Faction picture of the signup screen (slices 002, 062; art pipeline of 047): `public/factions/<code>.webp` at
 * 512 px with its `-256.webp` small variant, drawn from the `factions/<code>` entries of `scripts/art/manifest.mts`.
 */
export const factionArtSrc = (code: FactionCode): string => `/factions/${code}.webp`
