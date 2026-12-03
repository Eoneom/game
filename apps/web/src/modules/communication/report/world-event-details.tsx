import React from 'react'
import { Link } from '@tanstack/react-router'
import type { ReportCaravanMetadata, ReportWorldEventMetadata } from '@eoneom/api-client'

import { Report } from '#types'
import { LayoutDetailsContent } from '#ui/layout/details/content'
import { ReportTypeLabels } from '#communication/report/translations'
import { CoordinatesLink } from '#ui/coordinates-link'
import { GameTime } from '#ui/game-time'
import { LinkifiedText } from '#ui/linkified-text'
import { ResourceAmount } from '#ui/resource/resource-amount'
import { ResourceList } from '#ui/resource/resource-list'
import { CARAVAN_RESOURCE_NAMES, HORDE_TIER_LABELS, WORLD_EVENT_NAMES, formatPercent } from '#world-event/translations'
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

/** `world_event` report (slice 053). */
export const WorldEventReportDetails: React.FC<{ report: Report, metadata: ReportWorldEventMetadata }> = ({ report, metadata }) => (
  <LayoutDetailsContent>
    <h1>{metadata.kind === 'story' ? `Chroniques — ${metadata.title}` : `${ReportTypeLabels[report.type]} — ${WORLD_EVENT_NAMES[metadata.code] ?? ''}`}</h1>
    {metadata.kind === 'story' ? (
      <p className="m-0 whitespace-pre-line text-body text-ink"><LinkifiedText text={metadata.body} /></p>
    ) : worldEventReportLines(metadata, report.recorded_at).map((line, index) => <p key={index} className="m-0 text-body text-amber-dim">{line}</p>)}
    <Link to="/events" className="mt-2 block text-meta text-amber underline">Voir les événements</Link>
  </LayoutDetailsContent>
)

/** The lines of a `caravan` report (slice 053). */
export const caravanReportLines = (caravan: ReportCaravanMetadata): React.ReactNode[] => caravan.lots_sold > 0
  ? [
    <>{formatInteger(caravan.lots_sold)} lots vendus à <ResourceAmount resource="water" amount={caravan.price} /> pièce : <ResourceAmount resource="water" amount={caravan.water} />.</>,
    ...(caravan.unsold_lots > 0 ? [ `${formatInteger(caravan.unsold_lots)} lots invendus repartent avec vos transporteurs.` ] : []),
  ]
  : [ caravan.world_event_id ? 'La caravane n\'a rien acheté : demande épuisée ou votre part atteinte. Tout repart avec vos transporteurs.' : 'La caravane était repartie. Tout repart avec vos transporteurs.' ]

/** `caravan` report (slice 053). */
export const CaravanReportDetails: React.FC<{ report: Report, caravan: ReportCaravanMetadata }> = ({ report, caravan }) => (
  <LayoutDetailsContent>
    <h1>{ReportTypeLabels[report.type]} — {CARAVAN_RESOURCE_NAMES[caravan.resource]}</h1>
    <p className="details-meta">Caravane en <CoordinatesLink coordinates={report.destination} /></p>
    {caravanReportLines(caravan).map((line, index) => <p key={index} className="m-0 text-body text-amber-dim">{line}</p>)}
  </LayoutDetailsContent>
)
