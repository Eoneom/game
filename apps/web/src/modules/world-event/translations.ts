import type { ExchangeResource, WorldEventView } from '@eoneom/api-client'

import { formatCoordinates } from '#helpers/coordinates'
import { formatResourceAmount } from '#ui/resource/format'

/** French copy of slice 053 (world events). */
export const WORLD_EVENT_NAMES: Record<string, string> = {
  ash_night: 'Nuit des cendres',
  radioactive_storm: 'Tempête radioactive',
  mist: 'Brume',
  merchant_caravan: 'Caravane marchande',
  crashed_convoy: 'Convoi écrasé',
  relic_surfacing: 'Résurgence',
}

/** Name of an event: story events carry their title. */
export const worldEventName = (event: Pick<WorldEventView, 'code' | 'story'>): string =>
  event.story?.title ?? WORLD_EVENT_NAMES[event.code] ?? 'Chroniques'

export const WORLD_EVENT_STATUS_LABELS: Record<WorldEventView['status'], string> = {
  announced: 'Annoncé',
  active: 'En cours',
  finished: 'Terminé',
  cancelled: 'Annulé',
}

export const HORDE_TIER_LABELS = [ 'aucun', 'Bronze', 'Argent', 'Or' ] as const

export const CARAVAN_RESOURCE_NAMES: Record<ExchangeResource, string> = {
  plastic: 'le plastique',
  mushroom: 'les champignons',
  plasma: 'le plasma',
} as Record<ExchangeResource, string>

export const WORLD_EVENT_COPY = {
  navEntry: 'Événements',
  navActive: 'événement en cours',
  pageTitle: 'Événements',
  current: 'En cours et à venir',
  chronicles: 'Chroniques',
  empty: 'Aucun événement annoncé pour le moment.',
  noChronicles: 'Aucun événement terminé.',
  details: 'Détails',
  hide: 'Masquer',
  more: (count: number) => `+${count}`,
  viewOnMap: 'Voir sur la carte',
  sendCarriers: 'Envoyer des transporteurs',
  collect: 'Récupérer',
  explore: 'Explorer',
  reinforce: 'Renforcer',
  myCities: 'Mes villes',
  alliance: 'Alliance',
  topPlayers: 'Meilleurs défenseurs',
  topAlliances: 'Meilleures alliances',
  ratio: 'Hordes repoussées',
  firstComeFirstServed: 'Premier arrivé, premier servi',
  hordeTag: (wave?: { wave: number, wave_count: number } | null) => wave ? `Horde — vague ${wave.wave}/${wave.wave_count}` : 'Horde',
  stormChip: 'Tempête −30 %',
  storyPrefix: 'Chroniques',
  announcementLabel: 'Annonce',
} as const

const pad = (value: number) => String(value).padStart(2, '0')

/** « 1 j 22 h », « 5 h 10 », « 12 min ». */
export const formatCountdown = (ms: number): string => {
  const total = Math.max(0, Math.floor(ms / 1000))
  const days = Math.floor(total / 86_400)
  const hours = Math.floor((total % 86_400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  if (days > 0) return `${days} j ${hours} h`
  if (hours > 0) return `${hours} h ${pad(minutes)}`
  return `${minutes} min`
}

/** « 1:12:40 », for the horde wave timer. */
export const formatClockCountdown = (ms: number): string => {
  const total = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  return `${hours}:${pad(minutes)}:${pad(seconds)}`
}

export const formatPercent = (ratio: number): string => `${Math.round(ratio * 100)} %`

const at = (point: { x: number, y: number } | null | undefined) => point ? formatCoordinates(point) : ''

/** Effect lines of an environmental event. */
export const effectLines = (event: WorldEventView): string[] => {
  const effects = event.effects
  if (!effects) return []
  const lines: string[] = []
  if (effects.production_multiplier !== undefined) {
    lines.push(`Production des villes et avant-postes de la région ${formatPercent(effects.production_multiplier - 1).replace('-', '−')}`)
  }
  if (effects.movement_duration_multiplier !== undefined) {
    lines.push(`Déplacements depuis ou vers la région +${Math.round((effects.movement_duration_multiplier - 1) * 100)} % de durée`)
  }
  if (effects.hides_incoming) {
    lines.push('Attaques entrantes dans la région invisibles jusqu\'à leur arrivée')
  }
  if (effects.espionage_penalty) {
    lines.push(`Rapports d'espionnage dans la région : palier −${effects.espionage_penalty}`)
  }
  return lines
}

type BannerTone = 'warning' | 'danger' | 'info'

/** One banner line (slice 053 « Shell banner ») and its tone. */
export const bannerLine = (event: WorldEventView, now: number, touched = false): { text: string, tone: BannerTone } => {
  switch (event.kind) {
    case 'horde':
      if (event.status === 'announced') {
        return { text: `Nuit des cendres dans ${formatCountdown(event.starts_at - now)} — préparez vos défenses`, tone: 'warning' }
      }
      return {
        text: [
          event.horde
            ? `Nuit des cendres — vague ${Math.min(event.horde.wave + 1, event.horde.wave_count)}/${event.horde.wave_count}${event.horde.next_wave_at ? ` dans ${formatClockCountdown(event.horde.next_wave_at - now)}` : ''}`
            : 'Nuit des cendres',
          event.horde ? `Repoussées ${formatPercent(event.horde.destroyed_ratio)} (${HORDE_TIER_LABELS[event.horde.tier]})` : null,
        ].filter(Boolean).join(' · '),
        tone: 'danger',
      }
    case 'environment': {
      const name = WORLD_EVENT_NAMES[event.code] ?? ''
      const when = event.status === 'announced' ? `dans ${formatCountdown(event.starts_at - now)}` : `encore ${formatCountdown(event.ends_at - now)}`
      return {
        text: `${name} sur ${at(event.region?.center)} — ${when}${touched ? ' · vos emplacements sont touchés' : ''}`,
        tone: 'warning',
      }
    }
    case 'opportunity': {
      if (event.code === 'merchant_caravan' && event.caravan) {
        return {
          text: `Caravane marchande en ${at(event.point)} : achète ${CARAVAN_RESOURCE_NAMES[event.caravan.resource]} ${formatResourceAmount('water', event.caravan.price)} / lot — ${formatCountdown((event.status === 'announced' ? event.starts_at : event.ends_at) - now)}`,
          tone: 'info',
        }
      }
      const name = WORLD_EVENT_NAMES[event.code] ?? ''
      return {
        text: event.point ? `${name} en ${at(event.point)} — encore ${formatCountdown(event.ends_at - now)}` : `${name} dans ${formatCountdown(event.starts_at - now)}`,
        tone: 'info',
      }
    }
    default:
      return { text: `${WORLD_EVENT_COPY.storyPrefix} : ${event.story?.title ?? ''}`, tone: 'info' }
  }
}

/** Banner priority: active horde, announced horde, story, environment, opportunity. */
export const bannerPriority = (event: WorldEventView): number => {
  if (event.kind === 'horde') return event.status === 'active' ? 0 : 1
  if (event.kind === 'story') return 2
  if (event.kind === 'environment') return 3
  return 4
}
