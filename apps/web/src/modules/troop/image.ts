import { TroopCode } from '@eoneom/api-client'

import { guildExclusiveArtSrc } from '#guild/art'

/** Every troop has its own picture (slice 047); guild exclusives follow the viewer's faction (#guild/art). */
export const troopImageSrc = (code: TroopCode): string => guildExclusiveArtSrc(code) ?? `/troops/${code}.webp`
