import type { ExchangeResource, WorldEventView } from '@eoneom/api-client'

import { formatCoordinates } from '#helpers/coordinates'
import { formatDuration } from '#helpers/duration'
import { formatResourceAmount } from '#ui/resource/format'
import { formatGameTime } from '#ui/game-time'

/** French copy of slice 053 (world events). */
export const WORLD_EVENT_NAMES: Record<string, string> = {
  ash_night: 'Nuit des cendres',
  radioactive_storm: 'Tempête radioactive',
  mist: 'Brume',
  merchant_caravan: 'Caravane marchande',
  crashed_convoy: 'Convoi écrasé',
  relic_surfacing: 'Résurgence',
  fertile_rain: 'Pluie fertile',
  clear_sky: 'Ciel dégagé',
  tailwind: 'Vent porteur',
}

/** Slice 076: storm and mist are harmful, the Embellies favourable. */
export const isFavourableEvent = (event: Pick<WorldEventView, 'code' | 'effects'>): boolean => event.effects?.polarity === 'favourable'
  || event.code === 'fertile_rain' || event.code === 'clear_sky' || event.code === 'tailwind'

/** Storms and mists can be seeded (slice 076). */
export const isSeedableEvent = (event: Pick<WorldEventView, 'code'>): boolean => event.code === 'radioactive_storm' || event.code === 'mist'

/** French resource names in the effect lines (slice 076). */
const RESOURCE_EFFECT_NAMES: Record<string, string> = {
  plastic: 'plastique',
  mushroom: 'champignons',
  plasma: 'plasma',
  water: 'eau pure',
}

/** « +40 % », « −22 % » from a multiplier. */
export const formatSignedPercent = (multiplier: number): string => {
  const percent = Math.round((multiplier - 1) * 100)
  return percent >= 0 ? `+${percent} %` : `−${Math.abs(percent)} %`
}

/** « jusqu'à 16:40 », « jusqu'à demain à 16:40 », « jusqu'au 5 déc. à 16:40 »: the text form of a future end (slice 076). */
export const untilText = (at: number, now: number): string => {
  const when = formatGameTime(at, now)
  if (when.startsWith('à ')) return `jusqu'${when}`
  if (when.startsWith('le ')) return `jusqu'au ${when.slice(3)}`
  return `jusqu'à ${when}`
}

/** « champignons +40 %, eau pure +20 % » from resource multipliers, in the usual resource order. */
export const resourceEffects = (multipliers: Partial<Record<string, number>>): string => [ 'plastic', 'mushroom', 'plasma', 'water' ]
  .filter(resource => multipliers[resource] !== undefined && multipliers[resource] !== 1)
  .map(resource => `${RESOURCE_EFFECT_NAMES[resource]} ${formatSignedPercent(multipliers[resource] as number)}`)
  .join(', ')

/** Name of an event: story events carry their title. */
export const worldEventName = (event: Pick<WorldEventView, 'code' | 'story'>): string =>
  event.story?.title ?? WORLD_EVENT_NAMES[event.code] ?? 'Chroniques'

export const WORLD_EVENT_STATUS_LABELS: Record<WorldEventView['status'], string> = {
  announced: 'Annoncé',
  active: 'En cours',
  finished: 'Terminé',
  cancelled: 'Annulé',
}

/** Result of a horde wave on a city, as the « Mes villes » glyphs announce it (✓ / ✗ / …). */
export const WAVE_RESULT_LABELS: Record<'held' | 'lost' | 'pending', string> = {
  held: 'tenue',
  lost: 'perdue',
  pending: 'en approche',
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
  clearings: 'Trouées',
  seed: 'Ensemencer',
  announcementLabel: 'Annonce',
} as const

/** « 1 j 22 h », « 5 h 10 », « 12 min », from milliseconds (the `compact` style, slice 067). */
export const formatCountdown = (ms: number): string => formatDuration(ms / 1000, 'compact')

/** « 1:12:40 », « 12:40 », for the horde wave timer (the `clock` style, slice 067). */
export const formatClockCountdown = (ms: number): string => formatDuration(ms / 1000, 'clock')

export const formatPercent = (ratio: number): string => `${Math.round(ratio * 100)} %`

const at = (point: { x: number, y: number } | null | undefined) => point ? formatCoordinates(point) : ''

/** Effect lines of an environmental event. */
export const effectLines = (event: WorldEventView, { dome: withDome = true }: { dome?: boolean } = {}): string[] => {
  const effects = event.effects
  if (!effects) return []
  const lines: string[] = []
  if (effects.production_multiplier !== undefined) {
    const dome = withDome && event.code === 'radioactive_storm' ? ' (moins avec une Coupole antiradiations)' : ''
    lines.push(`Production des villes et avant-postes de la région ${formatPercent(effects.production_multiplier - 1).replace('-', '−')}${dome}`)
  }
  const resources = effects.resource_multipliers ?? {}
  if (resources.mushroom !== undefined) {
    lines.push(`Champignons des villes et avant-postes de la région ${formatSignedPercent(resources.mushroom)}`)
  }
  if (resources.water !== undefined) {
    lines.push(`Eau pure des villes de la région ${formatSignedPercent(resources.water)}`)
  }
  if (resources.plasma !== undefined) {
    lines.push(`Plasma des villes de la région ${formatSignedPercent(resources.plasma)}`)
  }
  if (effects.solar_multiplier !== undefined) {
    lines.push(`Énergie solaire des villes de la région ${formatSignedPercent(effects.solar_multiplier)}`)
  }
  if (resources.plastic !== undefined) {
    lines.push(`Plastique des villes et avant-postes de la région ${formatSignedPercent(resources.plastic)}`)
  }
  if (effects.movement_duration_multiplier !== undefined) {
    lines.push(`Déplacements depuis ou vers la région ${formatSignedPercent(effects.movement_duration_multiplier)} de durée`)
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
      text: `${name} sur ${at(event.region?.current_center ?? event.region?.center)} — ${when}${touched ? ' · vos emplacements sont touchés' : ''}`,
      // Slice 076: an Embellie is good news.
      tone: isFavourableEvent(event) ? 'info' : 'warning',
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

/** Banner priority: active horde, announced horde, story, harmful then favourable environment (slice 076), opportunity. */
export const bannerPriority = (event: WorldEventView): number => {
  if (event.kind === 'horde') return event.status === 'active' ? 0 : 1
  if (event.kind === 'story') return 2
  if (event.kind === 'environment') return isFavourableEvent(event) ? 3.5 : 3
  return 4
}
