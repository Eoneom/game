import React from 'react'
import type { ReportGuildMetadata } from '@eoneom/api-client'

import type { ReportBuilder, ReportFact, ReportTone } from '#communication/report/layout'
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

const GUILD_TONES: Partial<Record<ReportGuildMetadata['event'], ReportTone>> = {
  delivered: 'success',
  failed: 'failure',
  expired: 'failure',
  reopened: 'failure',
}

/** `guild` report (slice 056, 075 §3.5): the first sentence leads, the others go in the details. */
export const guildView: ReportBuilder = report => {
  const guild = report.guild
  if (!guild) return null
  const [ headline, ...rest ] = guildReportLines(guild)
  const facts: ReportFact[] = [ { label: 'Guilde', value: guild.guild_name } ]
  if (guild.event === 'delivered' && guild.water !== undefined) {
    facts.push({ label: 'Récompense', value: <ResourceAmount resource="water" amount={guild.water} /> })
  }
  if (guild.refund) facts.push({ label: 'Remboursé', value: <ResourceList amounts={guild.refund} /> })
  if (guild.strike) facts.push({ label: 'Pénalité', value: 'plus de commande pendant un temps' })
  return {
    headline,
    tone: GUILD_TONES[guild.event] ?? 'neutral',
    facts,
    actions: [ { label: 'Voir les guildes', to: '/guilds' } ],
    details: rest.length > 0 ? <>{rest.map((line, index) => <p key={index}>{line}</p>)}</> : undefined,
  }
}
