import React from 'react'
import type { ReportCaravanMetadata, ReportWorldEventMetadata } from '@eoneom/api-client'

import type { ReportAction, ReportBuilder } from '#communication/report/layout'
import { CoordinatesLink } from '#ui/coordinates-link'
import { GameTime } from '#ui/game-time'
import { LinkifiedText } from '#ui/linkified-text'
import { ResourceAmount } from '#ui/resource/resource-amount'
import { ResourceList } from '#ui/resource/resource-list'
import { HORDE_TIER_LABELS, WORLD_EVENT_NAMES, formatPercent } from '#world-event/translations'
import { formatInteger } from '#helpers/number'
import { towardCompass } from '@server-core/world-event/drift'
import { formatWindow } from '#world-event/drift'

/** « Une tempête radioactive », « Une brume » (slice 071 report copy). */
const DRIFTING_NAMES: Record<string, string> = {
  radioactive_storm: 'Une tempête radioactive',
  mist: 'Une brume',
}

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
        `${DRIFTING_NAMES[metadata.code] ?? name} dérive ${towardCompass(metadata.heading)} et passera sur vos emplacements :`,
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
  default:
    return []
  }
}

const plainLine = (count: number, one: string, many: string): string => `${formatInteger(count)} ${count > 1 ? many : one}`

/** `world_event` report (slice 053, 075 §3.5): a horde summary, an environment notice or a story. */
export const worldEventView: ReportBuilder = report => {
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
  const name = WORLD_EVENT_NAMES[metadata.code] ?? 'Un événement'
  return {
    headline: typeof metadata.heading === 'number'
      ? <>{DRIFTING_NAMES[metadata.code] ?? name} passera sur {formatInteger(metadata.locations.length)} de vos emplacements</>
      : <>{name} sur vos emplacements jusqu&apos;à <GameTime at={metadata.ends_at} /></>,
    tone: 'alert',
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
