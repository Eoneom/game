import { BuildingCode } from '@eoneom/api-client'

import { guildExclusiveArtSrc } from '#guild/art'

/** Every building has its own picture (slice 047); guild exclusives follow the viewer's faction (#guild/art). */
export const buildingImageSrc = (code: BuildingCode): string => guildExclusiveArtSrc(code) ?? `/buildings/${code}.webp`
