import React from 'react'
import type { ReportTerraformMetadata } from '@eoneom/api-client'

import { CoordinatesLink } from '#ui/coordinates-link'
import { LayoutDetailsContent } from '#ui/layout/details/content'
import {
  OutpostTerraformTypeLabels,
  TerraformCityTierLabels,
  TerraformOutpostTierLabels,
  TerraformResourceLabels,
  TerraformTrackLabels,
  formatTerraformBonus,
  formatTerraformCoefficient,
} from '#terraform/format'
import type { Coordinates } from '@eoneom/api-client'

const REASONS: Record<NonNullable<ReportTerraformMetadata['reason']>, string> = {
  captured: 'La place a été prise : les travaux sont perdus.',
  abandoned: 'La place a été abandonnée : les travaux sont perdus.',
  player: 'Travaux annulés.',
  destination_lost: 'L’avant-poste n’est plus à vous : le convoi rentre avec ses matériaux.',
}

/** « Régénération des sols · Grand chantier », « Foreuse profonde · Aménagement ». */
const terraformRunLabel = (metadata: Pick<ReportTerraformMetadata, 'location' | 'project' | 'tier'>): string => {
  if (metadata.location.kind === 'city') {
    const track = metadata.project as keyof typeof TerraformTrackLabels
    return `${TerraformTrackLabels[track]?.name ?? metadata.project} · ${TerraformCityTierLabels[metadata.tier]}`
  }
  const type = metadata.project as keyof typeof OutpostTerraformTypeLabels
  return `${OutpostTerraformTypeLabels[type] ?? metadata.project} · ${TerraformOutpostTierLabels[metadata.tier]}`
}

/** `terraform` report (slice 060): a run finished, an order cancelled or a convoy turned back. */
export const TerraformReportDetails: React.FC<{
  title: string
  destination: Coordinates
  terraform: ReportTerraformMetadata | undefined
}> = ({ title, destination, terraform }) => (
  <LayoutDetailsContent>
    <h1>{title}</h1>
    <p className="details-meta">
      {terraform?.location.kind === 'city' ? terraform.location.name ?? 'Ville' : 'Avant-poste'} <CoordinatesLink coordinates={destination} />
    </p>
    {terraform ? (
      <>
        <p>{terraformRunLabel(terraform)}</p>
        {terraform.event === 'finished' ? (
          <p>
            {TerraformResourceLabels[terraform.resource]} {formatTerraformBonus(terraform.gain)} :{' '}
            <span className="font-mono tabular-nums">
              {formatTerraformCoefficient(terraform.coefficient_before)} → {formatTerraformCoefficient(terraform.coefficient_after)}
            </span>
          </p>
        ) : (
          <p className="details-meta">{terraform.reason ? REASONS[terraform.reason] : 'Travaux interrompus.'}</p>
        )}
      </>
    ) : null}
  </LayoutDetailsContent>
)
