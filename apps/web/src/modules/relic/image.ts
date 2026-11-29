import type { RelicCode } from '@eoneom/api-client'

/** Every relic has its own picture `/relics/<code>.webp` (briefs of slice 051 §9, art pipeline apps/web/scripts/art). */
export const relicImageSrc = (code: RelicCode): string => `/relics/${code}.webp`
