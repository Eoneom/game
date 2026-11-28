import type { SiteKind, Stance, WorldSite } from '@eoneom/api-client'

import { formatCompactDuration } from '#helpers/transform'

/** Stance names of slice 049 (« consigne »). */
export const STANCE_LABELS: Record<Stance, string> = {
  bold: 'Audace',
  careful: 'Prudence',
  leave: 'Se retirer',
}

/** The stance control of the send wizard, in display order. */
export const STANCE_ORDER: Stance[] = [ 'careful', 'bold', 'leave' ]

export const SITE_WAIT_HELP = 'Vos troupes attendront vos ordres sur place jusqu\'à 6 h.'

/** « ●●○ » */
const tierPips = (tier: number | null): string => tier ? '●'.repeat(tier) + '○'.repeat(3 - tier) : ''

/** « Danger ●●○ » */
export const dangerLabel = (tier: number | null): string => tier ? `Danger ${tierPips(tier)}` : ''

export const SITE_KIND_LABELS: Record<SiteKind, string> = {
  public: 'Site d\'intérêt',
  trace: 'Piste',
  dig: 'Site de fouille',
  surfacing: 'Résurgence',
}

/** « 2 fouilles restantes », « 1 fouille restante ». */
const visitsLabel = (visits: number): string => `${visits} fouille${visits > 1 ? 's' : ''} restante${visits > 1 ? 's' : ''}`

/** « 2 j 4 h », « 3 h 05 », « 12 min ». */
const formatSiteDelay = (ms: number): string => {
  const seconds = Math.max(0, Math.round(ms / 1000))
  const days = Math.floor(seconds / 86_400)
  if (days > 0) return `${days} j ${Math.floor((seconds % 86_400) / 3600)} h`
  return formatCompactDuration(seconds)
}

/** Hover card and drawer lines of a site (slice 049 « Hover card »). */
export const siteLines = (site: WorldSite, now: number): string[] => {
  if (site.kind === 'trace' || site.kind === 'dig') {
    return [ site.chain ? `Récit : ${site.chain.title} — étape ${site.chain.step}` : SITE_KIND_LABELS[site.kind] ]
  }
  return [
    dangerLabel(site.tier),
    site.visits_left !== null ? `Fouilles restantes : ${site.visits_left}` : '',
    site.expires_at !== null ? `Disparaît dans ${formatSiteDelay(site.expires_at - now)}` : '',
    site.visited_by_me ? 'Déjà fouillé' : '',
  ].filter(Boolean)
}

/** Wizard preview: « Site : Bunker effondré — Danger ●●○ — 2 fouilles restantes ». */
export const describeSite = (site: Pick<WorldSite, 'name' | 'tier' | 'visits_left'>): string => [
  `Site : ${site.name}`,
  dangerLabel(site.tier),
  site.visits_left !== null ? visitsLabel(site.visits_left) : '',
].filter(Boolean).join(' — ')

/** « Sans réponse : Prudence dans 5 h 12 » */
export const timeoutLine = (stance: Stance | undefined, expires_at: number, now: number): string =>
  `Sans réponse : ${stance ? STANCE_LABELS[stance] : 'le choix par défaut'} dans ${formatSiteDelay(expires_at - now)}`
