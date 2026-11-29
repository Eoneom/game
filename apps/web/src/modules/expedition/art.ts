/**
 * Art of the sites: `/sites/<type>.webp` (briefs of slice 051 §2, art pipeline apps/web/scripts/art).
 * An unknown type falls back to the shared « Piste » picture.
 */
export const SITE_ART_TYPES: ReadonlySet<string> = new Set([
  'bunker',
  'convoy',
  'tower',
  'laboratory',
  'grove',
  'depot',
  'ash_altar',
  'spring',
  'trace',
  'dig',
])

export const siteArtSrc = (type: string): string => (SITE_ART_TYPES.has(type) ? `/sites/${type}.webp` : '/sites/trace.webp')
