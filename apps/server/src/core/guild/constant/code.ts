/** Relative imports only: re-exported by the API client (slice 056). */

/** The eight guilds (professions) of every playable faction. */
export enum GuildCode {
  BUILDERS = 'builders',
  SCHOLARS = 'scholars',
  MERCHANTS = 'merchants',
  HAULERS = 'haulers',
  ARMY = 'army',
  WARDENS = 'wardens',
  DIGGERS = 'diggers',
  SHADOWS = 'shadows',
}

export const GUILD_CODES: readonly GuildCode[] = Object.values(GuildCode)

/** Military guilds climb 5 % per boost step (150 % at most), the others 10 % (200 %). */
export const MILITARY_GUILD_CODES: ReadonlySet<GuildCode> = new Set([
  GuildCode.ARMY,
  GuildCode.WARDENS,
])

export const isGuildCode = (value: string): value is GuildCode => (GUILD_CODES as readonly string[]).includes(value)

/** The two board services of each guild (§3). */
export enum GuildServiceCode {
  ASSISTED_BUILD = 'builders.assisted_build',
  RAISE = 'builders.raise',
  KNOWLEDGE_TRANSFER = 'scholars.knowledge_transfer',
  RESEARCH_AGREEMENT = 'scholars.research_agreement',
  ORDER = 'merchants.order',
  CONVERSION = 'merchants.conversion',
  TRANSPORT = 'haulers.transport',
  REPATRIATION = 'haulers.repatriation',
  PAID_REINFORCEMENT = 'army.paid_reinforcement',
  COMMISSIONED_RAID = 'army.commissioned_raid',
  REPAIR = 'wardens.repair',
  FORTIFICATION = 'wardens.fortification',
  COMMISSIONED_EXPEDITION = 'diggers.commissioned_expedition',
  SCOUTING = 'diggers.scouting',
  COMMISSIONED_SPY = 'shadows.commissioned_spy',
  SALVAGE = 'shadows.salvage',
}

export const GUILD_SERVICE_CODES: readonly GuildServiceCode[] = Object.values(GuildServiceCode)

export const isGuildServiceCode = (value: string): value is GuildServiceCode => (GUILD_SERVICE_CODES as readonly string[]).includes(value)

/** The guild whose members take a service's jobs. */
export const serviceGuild = (service: GuildServiceCode): GuildCode => service.split('.')[0] as GuildCode

/** Services delivered by `POST /guild/job/:id/deliver`; the others complete on their own server-side trigger. */
export const DIRECT_GUILD_SERVICES: ReadonlySet<GuildServiceCode> = new Set([
  GuildServiceCode.RAISE,
  GuildServiceCode.KNOWLEDGE_TRANSFER,
  GuildServiceCode.RESEARCH_AGREEMENT,
])

export type GuildJobStatus = 'open' | 'taken' | 'delivered' | 'failed' | 'cancelled' | 'expired'
