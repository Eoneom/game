import { DefenseCode } from '@eoneom/api-client'

import { guildExclusiveArtSrc } from '#guild/art'

/** Every defense has its own picture (slice 047); guild exclusives follow the viewer's faction (#guild/art). */
export const defenseImageSrc = (code: DefenseCode): string => guildExclusiveArtSrc(code) ?? `/defenses/${code}.webp`
