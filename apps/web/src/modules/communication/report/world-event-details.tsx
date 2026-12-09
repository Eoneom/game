import React from 'react'
import type { ReportCaravanMetadata, ReportWorldEventMetadata } from '@eoneom/api-client'

import { ReportPlace, resolvePlace, type ReportAction, type ReportBuilder } from '#communication/report/layout'
import { CoordinatesLink } from '#ui/coordinates-link'
import { GameTime } from '#ui/game-time'
import { LinkifiedText } from '#ui/linkified-text'
import { ResourceAmount } from '#ui/resource/resource-amount'
import { ResourceList } from '#ui/resource/resource-list'
import { HORDE_TIER_LABELS, WORLD_EVENT_NAMES, formatPercent } from '#world-event/translations'
import { formatInteger } from '#helpers/number'
import { towardCompass } from '@server-core/world-event/drift'
import { formatWindow } from '#world-event/drift'

/** « Une tempête radioactive dérive vers l'est et passera sur vos emplacements : » (slices 071, 076 report copy). */
const DRIFTING_INTROS: Record<string, (toward: string) => string> = {
  radioactive_storm: toward => `Une tempête radioactive dérive ${toward} et passera sur vos emplacements :`,
  mist: toward => `Une brume dérive ${toward} et passera sur vos emplacements :`,
  fertile_rain: toward => `Une pluie fertile dérive ${toward} et passera sur vos emplacements :`,
  clear_sky: toward => `Une éclaircie dérive ${toward} et passera au-dessus de vos emplacements :`,
  tailwind: toward => `Un vent porteur souffle ${toward} et passera sur vos emplacements :`,
}

/** « Une tempête radioactive passera sur 2 de vos emplacements » (075 §3.5 headline, Embellies since 076). */
const DRIFTING_NAMES: Record<string, string> = {
  radioactive_storm: 'Une tempête radioactive',
  mist: 'Une brume',
  fertile_rain: 'Une pluie fertile',
  clear_sky: 'Une éclaircie',
  tailwind: 'Un vent porteur',
}

/** « la tempête radioactive », « la brume » in the Ensemencement report (slice 076). */
const SEEDED_NAMES: Record<string, string> = {
  radioactive_storm: 'la tempête radioactive',
  mist: 'la brume',
}

/** An Embellie's report is good news: the success tone, not the alert one (slice 076). */
const isFavourableReport = (metadata: ReportWorldEventMetadata): boolean => metadata.kind === 'environment'
  && (metadata.code === 'fertile_rain' || metadata.code === 'clear_sky' || metadata.code === 'tailwind')

/**
 * The lines of a `world_event` report (slice 053): horde summary, environment notice. Story texts render as prose.
 * Nodes since 067 (coordinates links, resource icons).
 */
export const worldEventReportLines = (metadata: ReportWorldEventMetadata, recordedAt = 0): React.ReactNode[] => {
  switch (metadata.kind) {
  case 'horde':
    return [
      `Vagues tenues : ${metadata.waves_held} · vagues perdues : ${metadata.waves_lost}.`,
      `Score personnel : ${formatInteger(metadata.score)}${metadata.rank ? ` (rang ${metadata.rank})` : ''}${metadata.alliance_rank ? ` · alliance au rang ${metadata.alliance_rank}` : ''}.`,
      `Hordes repoussées sur le serveur : ${formatPercent(metadata.destroyed_ratio)} · palier ${HORDE_TIER_LABELS[metadata.tier as 0 | 1 | 2 | 3]}.`,
      ...metadata.rewards.map(reward => <>{reward.label} : <ResourceList amounts={reward.resources} empty={null} /> à récupérer dans « Objectifs ».</>),
    ]
  case 'environment': {
    const name = WORLD_EVENT_NAMES[metadata.code] ?? 'Un événement'
    if (typeof metadata.heading === 'number') {
      // A drifting cloud (slice 071): every settlement on the track with its window, read from the report's moment.
      return [
        DRIFTING_INTROS[metadata.code]?.(towardCompass(metadata.heading)) ?? `${name} dérive ${towardCompass(metadata.heading)} et passera sur vos emplacements :`,
        ...metadata.locations.map(location => (
          <>
            {location.name ?? 'Avant-poste'} <CoordinatesLink coordinates={location.coordinates} />
            {location.from !== undefined && location.to !== undefined ? ` ${formatWindow({ from: location.from, to: location.to }, recordedAt)}` : ''}
          </>
        )),
        <>Fin prévue <GameTime at={metadata.ends_at} />.</>,
      ]
    }
    return [
      <>{name} s'abat sur vos emplacements, autour de <CoordinatesLink coordinates={metadata.region.center} /> (rayon {metadata.region.radius}).</>,
      ...metadata.locations.map(location => <>{location.name ?? 'Avant-poste'} <CoordinatesLink coordinates={location.coordinates} /></>),
      <>Fin prévue <GameTime at={metadata.ends_at} />.</>,
    ]
  }
  case 'clearing':
    // Slice 076: an ally opened a Trouée above one of the player's settlements.
    return [
      <>
        {metadata.by_player_name} a ensemencé {SEEDED_NAMES[metadata.code] ?? 'le nuage'} au-dessus de {metadata.target.name ?? 'Avant-poste'}{' '}
        {/* Read just before the launch: the report is written at it, and « à l'instant » would replace the start. */}
        <CoordinatesLink coordinates={metadata.target.coordinates} /> : trouée de rayon {metadata.radius} {formatWindow({ from: metadata.starts_at, to: metadata.ends_at }, Math.min(recordedAt, metadata.starts_at - 1))}.
      </>,
    ]
  default:
    return []
  }
}

const plainLine = (count: number, one: string, many: string): string => `${formatInteger(count)} ${count > 1 ? many : one}`

/** « sur Aube », « sur l'avant-poste (4, 7) », else « sur (4, 7) » (the Ensemencement headline, slice 076). */
const clearingPlacePhrase = (place: ReturnType<typeof resolvePlace>): React.ReactNode => {
  if (place.kind === 'city') return <>sur {place.name}</>
  if (place.kind === 'outpost') return <>sur l&apos;avant-poste <CoordinatesLink coordinates={place.coordinates} /></>
  return <>sur <CoordinatesLink coordinates={place.coordinates} /></>
}

/**
 * `world_event` report (slice 053, 075 §3.5): a horde summary, an environment notice, a story, or an ally's
 * Ensemencement over one of the player's settlements (slice 076).
 */
export const worldEventView: ReportBuilder = (report, context) => {
  const metadata = report.world_event
  if (!metadata) return null
  const events: ReportAction = { label: 'Voir les événements', to: '/events' }
  if (metadata.kind === 'story') {
    return {
      headline: `Chroniques — ${metadata.title}`,
      tone: 'neutral',
      facts: [],
      actions: [ events ],
      details: <p className="whitespace-pre-line text-ink"><LinkifiedText text={metadata.body} /></p>,
    }
  }
  const details = worldEventReportLines(metadata, report.recorded_at).map((line, index) => <p key={index}>{line}</p>)
  if (metadata.kind === 'horde') {
    const total = metadata.waves_held + metadata.waves_lost
    const rewards = metadata.rewards.filter(reward => Object.values(reward.resources).some(amount => (amount ?? 0) > 0))
    return {
      headline: `${WORLD_EVENT_NAMES[metadata.code] ?? 'Événement'} terminée : ${plainLine(metadata.waves_held, 'vague tenue', 'vagues tenues')} sur ${formatInteger(total)}`,
      tone: metadata.waves_lost === 0 ? 'success' : metadata.waves_held === 0 ? 'failure' : 'neutral',
      facts: [
        {
          label: 'Score personnel',
          value: `${formatInteger(metadata.score)}${metadata.rank ? ` (rang ${metadata.rank})` : ''}${metadata.alliance_rank ? ` · alliance au rang ${metadata.alliance_rank}` : ''}`,
        },
        {
          label: 'Sur le serveur',
          value: `${formatPercent(metadata.destroyed_ratio)} des hordes repoussées, palier ${HORDE_TIER_LABELS[metadata.tier as 0 | 1 | 2 | 3]}`,
        },
        ...(rewards.length > 0
          ? [ { label: 'Récompenses', value: <>{rewards.map(reward => <span key={reward.label} className="block">{reward.label} : <ResourceList amounts={reward.resources} empty={null} /></span>)}</> } ]
          : []),
      ],
      actions: rewards.length > 0 ? [ { label: 'Récupérer dans Objectifs', to: '/objectives' }, events ] : [ events ],
      details,
    }
  }
  if (metadata.kind === 'clearing') {
    // Slice 076: an ally opened a Trouée above one of the player's settlements.
    const place = resolvePlace(metadata.target.coordinates, context.directory, {
      name: metadata.target.name,
      outpost: metadata.target.kind === 'outpost',
    })
    return {
      headline: <>Ensemencement : une trouée s&apos;ouvre {clearingPlacePhrase(place)} jusqu&apos;à <GameTime at={metadata.ends_at} /></>,
      tone: 'success',
      facts: [
        { label: 'Ensemencé par', value: metadata.by_player_name },
        { label: 'Emplacement', value: <ReportPlace place={place} /> },
        { label: 'Nuage', value: WORLD_EVENT_NAMES[metadata.code] ?? 'Événement' },
        { label: 'Rayon', value: plainLine(metadata.radius, 'case', 'cases') },
        // Read just before the launch, as in the details line: « de 14:20 à 16:40 ».
        { label: 'Fenêtre', value: formatWindow({ from: metadata.starts_at, to: metadata.ends_at }, Math.min(report.recorded_at, metadata.starts_at - 1)) },
      ],
      actions: [ events ],
      details,
    }
  }
  const name = WORLD_EVENT_NAMES[metadata.code] ?? 'Un événement'
  return {
    headline: typeof metadata.heading === 'number'
      ? <>{DRIFTING_NAMES[metadata.code] ?? name} passera {metadata.code === 'clear_sky' ? 'au-dessus de' : 'sur'} {formatInteger(metadata.locations.length)} de vos emplacements</>
      : <>{name} sur vos emplacements jusqu&apos;à <GameTime at={metadata.ends_at} /></>,
    // An Embellie is good news (slice 076); a storm or a mist is an alert.
    tone: isFavourableReport(metadata) ? 'success' : 'alert',
    facts: [ { label: 'Fin prévue', value: <GameTime at={metadata.ends_at} /> } ],
    actions: [ events ],
    details,
  }
}

/** The lines of a `caravan` report (slice 053). */
export const caravanReportLines = (caravan: ReportCaravanMetadata): React.ReactNode[] => caravan.lots_sold > 0
  ? [
    <>{formatInteger(caravan.lots_sold)} lots vendus à <ResourceAmount resource="water" amount={caravan.price} /> pièce : <ResourceAmount resource="water" amount={caravan.water} />.</>,
    ...(caravan.unsold_lots > 0 ? [ `${formatInteger(caravan.unsold_lots)} lots invendus repartent avec vos transporteurs.` ] : []),
  ]
  : [ caravan.world_event_id ? 'La caravane n\'a rien acheté : demande épuisée ou votre part atteinte. Tout repart avec vos transporteurs.' : 'La caravane était repartie. Tout repart avec vos transporteurs.' ]
