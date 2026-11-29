import { FactionCode, GUILD_CODES } from '@eoneom/api-client'

/**
 * Guild exclusives (slice 056) are dressed by each playable faction its own way, so their pictures live in
 * `/guilds/<faction>/<code>.webp` (3 factions × 22 exclusives, briefs in apps/web/scripts/art/guilds.mts). As for
 * their names, the viewer's faction decides; it comes from the guild overview (`useGuildOverview`) and is
 * remembered between visits. Until it is known, or for a non-playable faction, the Confédération dressing shows.
 */
const STORAGE_KEY = 'guild_art_faction'
export const GUILD_ART_FACTIONS: readonly string[] = [ FactionCode.THE_CONFEDERATION, FactionCode.THE_SYMBIOSIS, FactionCode.THE_BASTION_ORDER ]
const DEFAULT_FACTION = FactionCode.THE_CONFEDERATION
const GUILDS = new Set<string>(GUILD_CODES)

const readStoredFaction = (): string | null => {
  try {
    return window.localStorage?.getItem(STORAGE_KEY) ?? null
  } catch {
    return null
  }
}

let viewer_faction: string | null = readStoredFaction()

export const setGuildArtFaction = (faction: FactionCode): void => {
  if (viewer_faction === faction) return
  viewer_faction = faction
  try {
    window.localStorage?.setItem(STORAGE_KEY, faction)
  } catch {
    // Storage unavailable: the faction is still kept for this visit.
  }
}

export const isGuildExclusiveCode = (code: string): boolean => code.includes('.') && GUILDS.has(code.split('.')[0])

/** The picture of a guild exclusive in the viewer's faction; undefined for codes that are not guild exclusives. */
export const guildExclusiveArtSrc = (code: string): string | undefined => {
  if (!isGuildExclusiveCode(code)) return undefined
  const faction = viewer_faction && GUILD_ART_FACTIONS.includes(viewer_faction) ? viewer_faction : DEFAULT_FACTION
  return `/guilds/${faction}/${code}.webp`
}
