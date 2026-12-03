import { GuildCode, type GuildJobStatus, type GuildExclusiveKind, type GuildConvertible } from '@eoneom/api-client'

import { resourceLabel } from '#ui/resource/resources'
import { formatDuration } from '#helpers/duration'

export const GUILD_COPY = {
  navEntry: 'Guildes',
  pageTitle: 'Guildes',
  tabGuild: 'Ma guilde',
  tabCatalogue: 'Les guildes',
  tabBoard: 'Tableau',
  join: 'Rejoindre',
  leave: 'Quitter la guilde',
  passive: 'Bonus permanent',
  boost: 'Élan',
  exclusives: 'Exclusivités',
  services: 'Commandes',
  members: 'membres',
  noGuild: 'Vous n’appartenez à aucune guilde. Un métier se choisit à tout moment ; le quitter met ses exclusivités en sommeil.',
  cooldown: 'Vous pourrez rejoindre une guilde',
  boostBuy: 'Renforcer l’élan',
  nextFade: 'Perd un cran',
  record: 'Votre registre',
  post: 'Publier une commande',
  mine: 'Mes commandes',
  open: 'Commandes ouvertes',
  take: 'Prendre',
  abandon: 'Rendre',
  cancel: 'Annuler',
  deliver: 'Livrer',
  emptyBoard: 'Aucune commande ouverte pour cette guilde.',
  coordinatesHidden: 'coordonnées réservées aux membres',
} as const

/** Glyph of each guild (placeholder emblems until the art of 047). */
export const GUILD_GLYPHS: Record<GuildCode, string> = {
  [GuildCode.BUILDERS]: '⚒',
  [GuildCode.SCHOLARS]: '✎',
  [GuildCode.MERCHANTS]: '⚖',
  [GuildCode.HAULERS]: '⛟',
  [GuildCode.ARMY]: '⚔',
  [GuildCode.WARDENS]: '⛨',
  [GuildCode.DIGGERS]: '⛏',
  [GuildCode.SHADOWS]: '◐',
}

export const JOB_STATUS_LABELS: Record<GuildJobStatus, string> = {
  open: 'Ouverte',
  taken: 'Prise',
  delivered: 'Livrée',
  failed: 'Échouée',
  cancelled: 'Annulée',
  expired: 'Expirée',
}

export const EXCLUSIVE_KIND_LABELS: Record<GuildExclusiveKind, string> = {
  troop: 'Unité',
  building: 'Bâtiment',
  defense: 'Défense',
  technology: 'Technologie',
}

/** From the shared resource table (slice 067). */
export const CONVERTIBLE_LABELS: Record<GuildConvertible, string> = {
  plastic: resourceLabel('plastic'),
  mushroom: resourceLabel('mushroom'),
  plasma: resourceLabel('plasma'),
}

/** « 3 j 04 h », « 5 h 12 », « 40 s », from milliseconds (the `compact` style, slice 067). */
export const formatDelay = (ms: number): string => formatDuration(ms / 1000, 'compact')

/** « +30 % » from a 1.3 multiplier. */
export const formatBoost = (multiplier: number): string => `+${Math.round((multiplier - 1) * 100)} %`
