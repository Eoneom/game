import React from 'react'
import type { ReportTerraformMetadata } from '@eoneom/api-client'

import { placePhrase, resolvePlace, type ReportBuilder } from '#communication/report/layout'
import {
  OutpostTerraformTypeLabels,
  TerraformCityTierLabels,
  TerraformOutpostTierLabels,
  TerraformResourceLabels,
  TerraformTrackLabels,
  formatTerraformBonus,
  formatTerraformCoefficient,
} from '#terraform/format'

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

/** `terraform` report (slice 060, 075 §3.5): a run finished, an order cancelled or a convoy turned back. */
export const terraformView: ReportBuilder = (report, context) => {
  const terraform = report.terraform
  if (!terraform) return null
  const where = placePhrase(resolvePlace(report.destination, context.directory, {
    name: terraform.location.kind === 'city' ? terraform.location.name : null,
    outpost: terraform.location.kind === 'outpost',
  }))
  const finished = terraform.event === 'finished'
  return {
    headline: finished
      ? <>Chantier terminé {where} : {TerraformResourceLabels[terraform.resource]} {formatTerraformBonus(terraform.gain)}</>
      : <>Travaux interrompus {where}</>,
    tone: finished ? 'success' : 'failure',
    facts: [
      { label: 'Chantier', value: terraformRunLabel(terraform) },
      finished
        ? { label: 'Coefficient', value: `${formatTerraformCoefficient(terraform.coefficient_before)} → ${formatTerraformCoefficient(terraform.coefficient_after)}` }
        : { label: 'Raison', value: terraform.reason ? REASONS[terraform.reason] : 'Travaux interrompus.' },
    ],
  }
}
