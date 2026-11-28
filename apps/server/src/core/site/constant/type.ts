/** Public site types of the first release (slice 049, content in slice 051). Relative imports only: shared with the API client. */
export const SITE_TYPE_CODES = [
  'bunker',
  'convoy',
  'tower',
  'laboratory',
  'grove',
  'depot',
  'ash_altar',
  'spring',
] as const

export type SiteTypeCode = typeof SITE_TYPE_CODES[number]

/** `public` sites are shared and deplete; `trace` / `dig` sites belong to one player; `surfacing` sites come with slice 050. */
export type SiteKind = 'public' | 'trace' | 'dig' | 'surfacing'

export const isSiteTypeCode = (value: unknown): value is SiteTypeCode => typeof value === 'string' && (SITE_TYPE_CODES as readonly string[]).includes(value)
