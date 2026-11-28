import React from 'react'
import { Link } from '@tanstack/react-router'
import type { ReportGuildMetadata } from '@eoneom/api-client'

import { Report } from '#types'
import { LayoutDetailsContent } from '#ui/layout/details/content'
import { ReportTypeLabels } from '#communication/report/translations'
import { formatExpeditionResources } from '#communication/report/expedition-details'

/** The lines of a `guild` report (slice 056 §7), from the reader's side. */
const guildReportLines = (metadata: ReportGuildMetadata): string[] => {
  const service = metadata.service_name ? `« ${metadata.service_name} »` : 'la commande'
  const other = metadata.other_player?.name
  const lines: string[] = []
  switch (metadata.event) {
  case 'taken':
    lines.push(`${other ?? 'Un membre'} a pris votre commande ${service}. L'échéance court.`)
    break
  case 'delivered':
    lines.push(metadata.role === 'taker'
      ? `Vous avez livré ${service} pour ${other ?? 'le demandeur'}.`
      : `${other ?? 'Le membre'} a livré votre commande ${service}.`)
    if (metadata.water !== undefined) lines.push(`Récompense versée : ${metadata.water.toLocaleString('fr-FR')} eau (taxe de guilde : ${(metadata.tax ?? 0).toLocaleString('fr-FR')}).`)
    break
  case 'reopened':
    lines.push(metadata.role === 'taker'
      ? `L'échéance de ${service} est passée : la commande retourne au tableau.`
      : `${other ?? 'Le membre'} n'a pas livré ${service} à temps : la commande est de nouveau ouverte.`)
    break
  case 'abandoned':
    lines.push(metadata.role === 'taker'
      ? `Vous avez rendu ${service}.`
      : `${other ?? 'Le membre'} a rendu votre commande ${service} : elle est de nouveau ouverte.`)
    break
  case 'cancelled':
    lines.push(`Votre commande ${service} est annulée.`)
    break
  case 'expired':
    lines.push(`Personne n'a pris ${service} en 7 jours : la commande a expiré.`)
    break
  case 'failed':
    lines.push(`${service} a échoué.`)
    break
  case 'boost_faded':
    lines.push(`L'élan de ${metadata.guild_name} est retombé à zéro.`)
    break
  }
  if (metadata.detail) lines.push(metadata.detail)
  if (metadata.refund) {
    lines.push(`Remboursé : ${formatExpeditionResources({
      plastic: metadata.refund.plastic ?? 0,
      mushroom: metadata.refund.mushroom ?? 0,
      plasma: metadata.refund.plasma ?? 0,
      water: metadata.refund.water ?? 0,
    })}.`)
  }
  if (metadata.strike) lines.push('Pénalité : vous ne pouvez plus prendre de commande pendant un temps.')
  return lines
}

/** `guild` report (slice 056). */
export const GuildReportDetails: React.FC<{ report: Report, guild: ReportGuildMetadata }> = ({ report, guild }) => (
  <LayoutDetailsContent>
    <h1>{ReportTypeLabels[report.type]} — {guild.guild_name}</h1>
    {guildReportLines(guild).map(line => <p key={line} className="m-0 text-body text-amber-dim">{line}</p>)}
    <Link to="/guilds" className="mt-2 block text-meta text-amber underline">Voir les guildes</Link>
  </LayoutDetailsContent>
)
