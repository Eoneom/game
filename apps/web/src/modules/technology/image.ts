import { TechnologyCode } from '@eoneom/api-client'

import { guildExclusiveArtSrc } from '#guild/art'

/** Every technology has its own picture (slice 047); guild exclusives follow the viewer's faction (#guild/art). */
export const technologyImageSrc = (code: TechnologyCode): string => guildExclusiveArtSrc(code) ?? `/technologies/${code}.webp`
