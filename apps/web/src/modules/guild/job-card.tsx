import React from 'react'
import classNames from 'classnames'
import type { GuildJobView, GuildPlaceView, GuildOverviewDataResponse } from '@eoneom/api-client'

import { BuildingTranslations } from '#building/translations'
import { DefenseTranslations } from '#defense/translations'
import { TechnologyTranslations } from '#technology/translations'
import { Button } from '#ui/button'
import {
  useAbandonGuildJob,
  useCancelGuildJob,
  useDeliverGuildJob,
  useTakeGuildJob,
} from '#guild/hooks'
import { CONVERTIBLE_LABELS, GUILD_COPY, JOB_STATUS_LABELS, formatDelay, formatWater } from '#guild/translations'

const place = (value: GuildPlaceView | undefined): string => {
  if (!value) return '—'
  const name = value.name ? `${value.name}${value.owner_name ? ` (${value.owner_name})` : ''}` : 'case'
  return value.coordinates ? `${name} · ${value.coordinates.x}, ${value.coordinates.y}` : `${name} · ${GUILD_COPY.coordinatesHidden}`
}

const goods = (resources?: { plastic?: number, mushroom?: number, plasma?: number } | null): string => [
  resources?.plastic ? `${resources.plastic.toLocaleString('fr-FR')} plastique` : null,
  resources?.mushroom ? `${resources.mushroom.toLocaleString('fr-FR')} champignon` : null,
  resources?.plasma ? `${resources.plasma.toLocaleString('fr-FR')} plasma` : null,
].filter(Boolean).join(', ') || '—'

/** The parameters of a job as French lines (§5 « Board view »). */
const jobParamLines = (job: GuildJobView): string[] => {
  const p = job.params
  const lines: string[] = []
  if (p.city) lines.push(`Ville : ${place(p.city)}`)
  if (p.destination) lines.push(`Destination : ${place(p.destination)}`)
  if (p.source) lines.push(`${p.source_kind === 'outpost' ? 'Avant-poste' : 'Épaves'} : ${place(p.source)}`)
  if (p.target) lines.push(`Cible : ${place(p.target)}`)
  if (p.building_code) lines.push(`Bâtiment : ${BuildingTranslations[p.building_code].name}`)
  if (p.technology_code) lines.push(`Technologie : ${TechnologyTranslations[p.technology_code].name} (niveau ${(p.level ?? 0) + 1})`)
  if (p.defense_code) lines.push(`Défense : ${p.count ?? 0} × ${DefenseTranslations[p.defense_code].name}`)
  if (p.engineers) lines.push(`${p.engineers} ingénieurs`)
  if (p.min_power) lines.push(`Puissance minimale ${p.min_power.toLocaleString('fr-FR')}`)
  if (p.hours) lines.push(`Durée ${p.hours} h`)
  if (p.days) lines.push(`Durée ${p.days} jours`)
  if (p.radius) lines.push(`Rayon ${p.radius}`)
  if (p.resources) lines.push(`Ressources : ${goods(p.resources)}`)
  if (p.from && p.to) lines.push(`${(p.amount ?? 0).toLocaleString('fr-FR')} ${CONVERTIBLE_LABELS[p.from].toLowerCase()} → ${CONVERTIBLE_LABELS[p.to].toLowerCase()}${p.expected ? ` (${goods(p.expected)})` : ''}`)
  if (p.lost) lines.push(`Défenses perdues : ${Object.entries(p.lost).map(([ code, count ]) => `${count} × ${DefenseTranslations[code as keyof typeof DefenseTranslations]?.name ?? code}`).join(', ')}`)
  return lines
}

/** One job of the board or of « Mes commandes », with the actions of the viewer's role. */
export const GuildJobCard: React.FC<{
  job: GuildJobView
  overview: GuildOverviewDataResponse
  now: number
  payoutCityId: string
}> = ({ job, overview, now, payoutCityId }) => {
  const take = useTakeGuildJob()
  const abandon = useAbandonGuildJob()
  const cancel = useCancelGuildJob()
  const deliver = useDeliverGuildJob()
  const service = overview.guilds.flatMap(guild => guild.services).find(entry => entry.code === job.service_code)
  const member = overview.membership.guild_code === job.guild_code
  const requester = `${job.requester.alliance_tag ? `[${job.requester.alliance_tag}] ` : ''}${job.requester.name}`
  return (
    <li className={classNames('space-y-2 rounded-sm border p-3', job.taken_by_me ? 'border-amber/60' : 'border-rust/40')} data-job={job.id}>
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="m-0 text-heading text-amber">{job.service_name}</h4>
        <span className="text-caption uppercase tracking-wider text-label">{JOB_STATUS_LABELS[job.status]}</span>
      </header>
      <p className="m-0 text-meta text-label">
        {requester} · {job.requester.delivered} livrée(s), {job.requester.failed} manquée(s)
        {job.taker ? ` · pris par ${job.taker.alliance_tag ? `[${job.taker.alliance_tag}] ` : ''}${job.taker.name}` : ''}
      </p>
      <ul className="m-0 list-none space-y-0.5 p-0 text-meta text-ink">
        {jobParamLines(job).map(line => <li key={line}>{line}</li>)}
      </ul>
      <p className="m-0 text-meta">
        <span className="text-amber">{formatWater(job.reward_water)}</span>
        <span className="text-label"> · {formatWater(job.payout_water)} après la taxe de 5 %</span>
        {job.held.plastic + job.held.mushroom + job.held.plasma > 0 ? <span className="text-label"> · en dépôt : {goods(job.held)}</span> : null}
      </p>
      <p className="m-0 text-caption text-muted">
        Publiée il y a {formatDelay(now - job.posted_at)} ·{' '}
        {job.status === 'taken' && job.deadline_at ? `échéance dans ${formatDelay(job.deadline_at - now)}` : `délai de livraison ${formatDelay(job.deadline_ms)}`}
        {job.progress?.stay_since ? ` · sur place depuis ${formatDelay(now - job.progress.stay_since)}` : ''}
        {job.progress?.stage === 'delivery' ? ' · marchandise en route' : ''}
        {job.progress?.complete_at ? ` · terminé dans ${formatDelay(job.progress.complete_at - now)}` : ''}
      </p>
      <div className="flex flex-wrap gap-2">
        {job.status === 'open' && member && !job.mine ? (
          <Button onClick={() => take.mutate({ job_id: job.id, city_id: payoutCityId || undefined })} disabled={take.isPending}>{GUILD_COPY.take}</Button>
        ) : null}
        {job.status === 'taken' && job.taken_by_me && service?.direct ? (
          <Button onClick={() => deliver.mutate(job.id)} disabled={deliver.isPending}>{GUILD_COPY.deliver}</Button>
        ) : null}
        {job.status === 'taken' && job.taken_by_me ? (
          <Button variant="ghost" onClick={() => abandon.mutate(job.id)} disabled={abandon.isPending}>{GUILD_COPY.abandon}</Button>
        ) : null}
        {job.status === 'open' && job.mine ? (
          <Button variant="ghost" onClick={() => cancel.mutate(job.id)} disabled={cancel.isPending}>{GUILD_COPY.cancel}</Button>
        ) : null}
      </div>
    </li>
  )
}
