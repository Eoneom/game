/** Journal arcs, chains and relic codes (slice 049; relics are slice 050). Relative imports only. */
export const CHAIN_IDS = [
  'mother_compass',
  'strain_heart',
  'rampart_key',
  'first_ash_censer',
  'ostrel_prism',
  'varga_eye',
] as const

export type ChainId = typeof CHAIN_IDS[number]

export const RELIC_CODES = [
  'mother_compass',
  'strain_heart',
  'rampart_key',
  'first_ash_censer',
  'ostrel_prism',
  'varga_eye',
] as const

export type RelicCode = typeof RELIC_CODES[number]

/** Loose lore arcs drawn by `fragment { lore }` outcomes. */
export const LORE_ARCS = [
  'before',
  'last_years',
] as const

export type LoreArcId = typeof LORE_ARCS[number]

export type ArcId = LoreArcId | 'world' | ChainId

export const isChainId = (value: unknown): value is ChainId => typeof value === 'string' && (CHAIN_IDS as readonly string[]).includes(value)
