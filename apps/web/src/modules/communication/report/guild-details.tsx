import React from 'react'
import { Link } from '@tanstack/react-router'
import type { ReportGuildMetadata } from '@eoneom/api-client'

import { Report } from '#types'
import { LayoutDetailsContent } from '#ui/layout/details/content'
import { ReportTypeLabels } from '#communication/report/translations'
import { PlayerLink } from '#player/link'
import { ResourceAmount } from '#ui/resource/resource-amount'
import { ResourceList } from '#ui/resource/resource-list'

/** The lines of a `guild` report (slice 056 §7), from the reader's side; nodes since 067 (player link, icons). */
const guildReportLines = (metadata: ReportGuildMetadata): React.ReactNode[] => {
  const service = metadata.service_name ? `« ${metadata.service_name} »` : 'la commande'
  const other = metadata.other_player ? <PlayerLink id={metadata.other_player.id} name={metadata.other_player.name} /> : null
  const lines: React.ReactNode[] = []
  switch (metadata.event) {
  case 'taken':
    lines.push(<>{other ?? 'Un membre'} a pris votre commande {service}. L'échéance court.</>)
    break
  case 'delivered':
    lines.push(metadata.role === 'taker'
      ? <>Vous avez livré {service} pour {other ?? 'le demandeur'}.</>
      : <>{other ?? 'Le membre'} a livré votre commande {service}.</>)
    if (metadata.water !== undefined) lines.push(<>Récompense versée : <ResourceAmount resource="water" amount={metadata.water} /> (taxe de guilde : <ResourceAmount resource="water" amount={metadata.tax ?? 0} />).</>)
    break
  case 'reopened':
    lines.push(metadata.role === 'taker'
      ? `L'échéance de ${service} est passée : la commande retourne au tableau.`
      : <>{other ?? 'Le membre'} n'a pas livré {service} à temps : la commande est de nouveau ouverte.</>)
    break
  case 'abandoned':
    lines.push(metadata.role === 'taker'
      ? `Vous avez rendu ${service}.`
      : <>{other ?? 'Le membre'} a rendu votre commande {service} : elle est de nouveau ouverte.</>)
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
    lines.push(<>Remboursé : <ResourceList amounts={metadata.refund} />.</>)
  }
  if (metadata.strike) lines.push('Pénalité : vous ne pouvez plus prendre de commande pendant un temps.')
  return lines
}

/** `guild` report (slice 056). */
export const GuildReportDetails: React.FC<{ report: Report, guild: ReportGuildMetadata }> = ({ report, guild }) => (
  <LayoutDetailsContent>
    <h1>{ReportTypeLabels[report.type]} — {guild.guild_name}</h1>
    {guildReportLines(guild).map((line, index) => <p key={index} className="m-0 text-body text-amber-dim">{line}</p>)}
    <Link to="/guilds" className="mt-2 block text-meta text-amber underline">Voir les guildes</Link>
  </LayoutDetailsContent>
)
