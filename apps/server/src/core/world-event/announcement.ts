import type { ExchangeResource } from '#core/exchange/value/resource'
import type { Coordinates } from '#core/world/value/coordinates'
import {
  isScheduledWorldEventCode,
  type ScheduledWorldEventCode,
  type WorldEventCode,
} from '#core/world-event/constant/code'
import { WORLD_EVENT_TIME_ZONE } from '#core/world-event/constant/rules'
import { towardCompass } from '#core/world-event/drift'
import {
  type HordeTier,
  tierLabel,
} from '#core/world-event/score'

/** French chat copy of world event announcements (slice 053 « Announcements »), generated server-side. */

const NNBSP = ' '
const NBSP = ' '

const WORLD_EVENT_NAMES: Record<ScheduledWorldEventCode, string> = {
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

const RESOURCE_NAMES: Record<ExchangeResource, string> = {
  plastic: 'le plastique',
  mushroom: 'les champignons',
  plasma: 'le plasma',
} as Record<ExchangeResource, string>

const clockFormatter = new Intl.DateTimeFormat('fr-FR', {
  timeZone: WORLD_EVENT_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** `18:00` in Europe/Paris. */
const formatClock = (at: number): string => clockFormatter.format(new Date(at))

const at = (point: Coordinates | null): string => point ? `(${point.x}, ${point.y})` : 'un lieu inconnu'

/** « 48 h », « 1 j 22 h », « 25 min ». */
const formatDelay = (ms: number): string => {
  const minutes = Math.max(0, Math.round(ms / 60_000))
  if (minutes < 60) {
    return `${minutes}${NBSP}min`
  }
  const hours = Math.round(minutes / 60)
  if (hours <= 48) {
    return `${hours}${NBSP}h`
  }
  const days = Math.floor(hours / 24)
  const rest = hours % 24
  return rest === 0 ? `${days}${NBSP}j` : `${days}${NBSP}j ${rest}${NBSP}h`
}

const percent = (ratio: number): string => `${Math.round(ratio * 100)}${NBSP}%`

const eventName = (code: WorldEventCode, story_title?: string): string => isScheduledWorldEventCode(code) ? WORLD_EVENT_NAMES[code] : story_title ?? 'Chroniques'

/** First sentence of a story body (up to the first `.`, `!` or `?` followed by a space). */
export const firstSentence = (body: string): string => {
  const match = body.match(/^.*?[.!?…](?=\s|$)/u)
  return (match ? match[0] : body).trim()
}

type AnnouncementContext = {
  code: WorldEventCode
  now: number
  starts_at: number
  point: Coordinates | null
  region_center: Coordinates | null
  resource?: ExchangeResource
  story?: { title: string, body: string }
  first_wave_at?: number
  /** Heading of a drifting storm or mist (slice 071); `null` or absent when static. */
  heading?: number | null
}

const hasHeading = (context: AnnouncementContext): context is AnnouncementContext & { heading: number } => typeof context.heading === 'number'

export const announcedMessage = (context: AnnouncementContext): string => {
  const delay = formatDelay(context.starts_at - context.now)
  switch (context.code) {
  case 'ash_night':
    return `[Annonce] La Nuit des cendres tombera dans ${delay}.`
  case 'radioactive_storm':
    return hasHeading(context)
      ? `[Annonce] Une tempête radioactive se forme près de ${at(context.region_center)} et dérivera ${towardCompass(context.heading)}.`
      : `[Annonce] Une tempête radioactive approche de ${at(context.region_center)}.`
  case 'mist':
    return hasHeading(context)
      ? `[Annonce] Une brume épaisse se forme près de ${at(context.region_center)} et dérivera ${towardCompass(context.heading)}.`
      : `[Annonce] Une brume épaisse va se lever autour de ${at(context.region_center)}.`
  case 'fertile_rain':
    return hasHeading(context)
      ? `[Annonce] Des nuages de pluie claire se forment près de ${at(context.region_center)} et dériveront ${towardCompass(context.heading)}.`
      : `[Annonce] Une pluie fertile va tomber autour de ${at(context.region_center)}.`
  case 'clear_sky':
    return hasHeading(context)
      ? `[Annonce] La couche de poussière s'amincit près de ${at(context.region_center)}${NNBSP}: une éclaircie dérivera ${towardCompass(context.heading)}.`
      : `[Annonce] La couche de poussière s'amincit au-dessus de ${at(context.region_center)}.`
  case 'tailwind':
    return hasHeading(context)
      ? `[Annonce] Un vent porteur se lève près de ${at(context.region_center)} et soufflera ${towardCompass(context.heading)}.`
      : `[Annonce] Un vent porteur va se lever autour de ${at(context.region_center)}.`
  case 'merchant_caravan':
    return `[Annonce] Une caravane marchande arrive en ${at(context.point)} dans ${delay}${NNBSP}: elle achètera ${context.resource ? RESOURCE_NAMES[context.resource] : 'des marchandises'} contre de l'eau.`
  case 'crashed_convoy':
    return `[Annonce] Un convoi s'est écrasé en ${at(context.point)}${NNBSP}: premier arrivé, premier servi.`
  case 'relic_surfacing':
    return `[Annonce] Le sol gronde${NNBSP}: une relique affleurera quelque part dans ${delay}.`
  default:
    return context.story ? `${context.story.title}${NNBSP}: ${firstSentence(context.story.body)}` : 'Chroniques'
  }
}

export const startedMessage = (context: AnnouncementContext): string => {
  switch (context.code) {
  case 'ash_night':
    return `La Nuit des cendres commence. Première vague à ${formatClock(context.first_wave_at ?? context.starts_at)}.`
  case 'radioactive_storm':
    return hasHeading(context)
      ? `La tempête radioactive s'abat sur ${at(context.region_center)} et dérive ${towardCompass(context.heading)}.`
      : `La tempête radioactive s'abat sur ${at(context.region_center)}.`
  case 'mist':
    return hasHeading(context)
      ? `La brume recouvre la région de ${at(context.region_center)} et dérive ${towardCompass(context.heading)}.`
      : `La brume recouvre la région de ${at(context.region_center)}.`
  case 'fertile_rain':
    return hasHeading(context)
      ? `Une pluie fertile tombe sur ${at(context.region_center)} et dérive ${towardCompass(context.heading)}.`
      : `Une pluie fertile tombe sur ${at(context.region_center)}.`
  case 'clear_sky':
    return hasHeading(context)
      ? `Le ciel se dégage au-dessus de ${at(context.region_center)}${NNBSP}; l'éclaircie dérive ${towardCompass(context.heading)}.`
      : `Le ciel se dégage au-dessus de ${at(context.region_center)}.`
  case 'tailwind':
    return hasHeading(context)
      ? `Le vent porteur souffle sur ${at(context.region_center)} ${towardCompass(context.heading)}.`
      : `Le vent porteur souffle sur ${at(context.region_center)}.`
  case 'merchant_caravan':
    return `La caravane marchande est arrivée en ${at(context.point)}.`
  case 'crashed_convoy':
    return `Un convoi s'est écrasé en ${at(context.point)}${NNBSP}: premier arrivé, premier servi.`
  case 'relic_surfacing':
    return `Résurgence${NNBSP}: une relique affleure en ${at(context.point)}.`
  default:
    return context.story ? `${context.story.title}${NNBSP}: ${firstSentence(context.story.body)}` : 'Chroniques'
  }
}

export const waveMessage = ({
  wave,
  wave_count,
  arrive_from,
  arrive_to,
}: {
  wave: number
  wave_count: number
  arrive_from: number
  arrive_to: number
}): string => `Vague ${wave}/${wave_count}${NNBSP}: les hordes sont en marche (arrivées de ${formatClock(arrive_from)} à ${formatClock(arrive_to)}).`

export const finishedMessage = ({
  code,
  destroyed_ratio,
  tier,
  early,
}: {
  code: WorldEventCode
  destroyed_ratio?: number
  tier?: HordeTier
  /** The convoy was emptied, the relic dug. */
  early?: boolean
}): string | null => {
  switch (code) {
  case 'ash_night':
    return `Nuit des cendres terminée${NNBSP}: ${percent(destroyed_ratio ?? 0)} des hordes repoussées (palier ${tierLabel(tier ?? 0)}).`
  case 'radioactive_storm':
    return 'La tempête radioactive s\'est dissipée.'
  case 'mist':
    return 'La brume s\'est levée.'
  case 'fertile_rain':
    return 'La pluie fertile a cessé.'
  case 'clear_sky':
    return 'Les nuages se sont refermés.'
  case 'tailwind':
    return 'Le vent porteur est retombé.'
  case 'merchant_caravan':
    return 'La caravane est repartie.'
  case 'crashed_convoy':
    return early ? 'Le convoi écrasé a été entièrement vidé.' : 'Les restes du convoi écrasé ont disparu.'
  case 'relic_surfacing':
    return early ? 'La relique de la Résurgence a été exhumée.' : 'La Résurgence s\'est refermée sans que personne n\'atteigne la relique.'
  default:
    return null
  }
}

export const cancelledMessage = (code: WorldEventCode, story_title?: string): string => `Événement annulé${NNBSP}: ${eventName(code, story_title)}.`

export const tierReachedMessage = (tier: HordeTier, ratio: number): string => `Palier ${tierLabel(tier)} atteint${NNBSP}: ${percent(ratio)} des hordes repoussées.`

/** Report tag of a horde battle. */
export const hordeWaveTag = (wave: number, wave_count: number): string => `Nuit des cendres — vague ${wave}/${wave_count}`
