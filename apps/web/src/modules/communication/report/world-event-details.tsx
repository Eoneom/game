import React from 'react'
import { Link } from '@tanstack/react-router'
import type { ReportCaravanMetadata, ReportWorldEventMetadata } from '@eoneom/api-client'

import { Report } from '#types'
import { LayoutDetailsContent } from '#ui/layout/details/content'
import { ReportTypeLabels } from '#communication/report/translations'
import { formatExpeditionResources } from '#communication/report/expedition-details'
import { CARAVAN_RESOURCE_NAMES, HORDE_TIER_LABELS, WORLD_EVENT_NAMES, formatPercent } from '#world-event/translations'

const coords = (point: { x: number, y: number }) => `(${point.x}, ${point.y})`

/** The lines of a `world_event` report (slice 053): horde summary, environment notice. Story texts render as prose. */
export const worldEventReportLines = (metadata: ReportWorldEventMetadata): string[] => {
  switch (metadata.kind) {
  case 'horde':
    return [
      `Vagues tenues : ${metadata.waves_held} · vagues perdues : ${metadata.waves_lost}.`,
      `Score personnel : ${metadata.score.toLocaleString('fr-FR')}${metadata.rank ? ` (rang ${metadata.rank})` : ''}${metadata.alliance_rank ? ` · alliance au rang ${metadata.alliance_rank}` : ''}.`,
      `Hordes repoussées sur le serveur : ${formatPercent(metadata.destroyed_ratio)} · palier ${HORDE_TIER_LABELS[metadata.tier as 0 | 1 | 2 | 3]}.`,
      ...metadata.rewards.map(reward => `${reward.label} : ${formatExpeditionResources({
        plastic: reward.resources.plastic ?? 0,
        mushroom: reward.resources.mushroom ?? 0,
        plasma: reward.resources.plasma ?? 0,
        water: reward.resources.water ?? 0,
      })} à récupérer dans « Objectifs ».`),
    ]
  case 'environment': {
    const name = WORLD_EVENT_NAMES[metadata.code] ?? 'Un événement'
    return [
      `${name} s'abat sur vos emplacements, autour de ${coords(metadata.region.center)} (rayon ${metadata.region.radius}).`,
      ...metadata.locations.map(location => `${location.name ?? 'Avant-poste'} ${coords(location.coordinates)}`),
      `Fin prévue le ${new Date(metadata.ends_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}.`,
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
      <p className="m-0 whitespace-pre-line text-body text-ink">{metadata.body}</p>
    ) : worldEventReportLines(metadata).map(line => <p key={line} className="m-0 text-body text-amber-dim">{line}</p>)}
    <Link to="/events" className="mt-2 block text-meta text-amber underline">Voir les événements</Link>
  </LayoutDetailsContent>
)

/** The lines of a `caravan` report (slice 053). */
export const caravanReportLines = (caravan: ReportCaravanMetadata): string[] => caravan.lots_sold > 0
  ? [
    `${caravan.lots_sold.toLocaleString('fr-FR')} lots vendus à ${caravan.price} eau pièce : ${caravan.water.toLocaleString('fr-FR')} eau pure.`,
    ...(caravan.unsold_lots > 0 ? [ `${caravan.unsold_lots.toLocaleString('fr-FR')} lots invendus repartent avec vos transporteurs.` ] : []),
  ]
  : [ caravan.world_event_id ? 'La caravane n\'a rien acheté : demande épuisée ou votre part atteinte. Tout repart avec vos transporteurs.' : 'La caravane était repartie. Tout repart avec vos transporteurs.' ]

/** `caravan` report (slice 053). */
export const CaravanReportDetails: React.FC<{ report: Report, caravan: ReportCaravanMetadata }> = ({ report, caravan }) => (
  <LayoutDetailsContent>
    <h1>{ReportTypeLabels[report.type]} — {CARAVAN_RESOURCE_NAMES[caravan.resource]}</h1>
    <p className="details-meta">Caravane en {coords(report.destination)}</p>
    {caravanReportLines(caravan).map(line => <p key={line} className="m-0 text-body text-amber-dim">{line}</p>)}
  </LayoutDetailsContent>
)
