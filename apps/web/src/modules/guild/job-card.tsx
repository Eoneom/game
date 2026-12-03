import React from 'react'
import classNames from 'classnames'
import type { GuildJobView, GuildPlaceView, GuildOverviewDataResponse } from '@eoneom/api-client'

import { DefenseTranslations } from '#defense/translations'
import { PlayerLink } from '#player/link'
import { Button } from '#ui/button'
import { ConfirmButton } from '#ui/confirm-button'
import { CoordinatesLink } from '#ui/coordinates-link'
import { ResourceAmount } from '#ui/resource/resource-amount'
import { ResourceList } from '#ui/resource/resource-list'
import { GameTime } from '#ui/game-time'
import { EntityLink } from '#ui/entity-link'
import { resourceLabel } from '#ui/resource/resources'
import {
  useAbandonGuildJob,
  useCancelGuildJob,
  useDeliverGuildJob,
  useTakeGuildJob,
} from '#guild/hooks'
import { GUILD_COPY, JOB_STATUS_LABELS, formatDelay } from '#guild/translations'
import { formatInteger } from '#helpers/number'

/** « Bastion (Joueur) · (3, 4) », the coordinates as a link; hidden coordinates say so. */
const Place: React.FC<{ value: GuildPlaceView | undefined }> = ({ value }) => {
  if (!value) return <>—</>
  const name = value.name ? `${value.name}${value.owner_name ? ` (${value.owner_name})` : ''}` : 'case'
  return value.coordinates
    ? <>{name} · <CoordinatesLink coordinates={value.coordinates} /></>
    : <>{name} · {GUILD_COPY.coordinatesHidden}</>
}

/** The parameters of a job as French lines (§5 « Board view »). */
const jobParamLines = (job: GuildJobView): { key: string, node: React.ReactNode }[] => {
  const p = job.params
  const lines: { key: string, node: React.ReactNode }[] = []
  const add = (key: string, node: React.ReactNode) => lines.push({ key, node })
  if (p.city) add('city', <>Ville : <Place value={p.city} /></>)
  if (p.destination) add('destination', <>Destination : <Place value={p.destination} /></>)
  if (p.source) add('source', <>{p.source_kind === 'outpost' ? 'Avant-poste' : 'Épaves'} : <Place value={p.source} /></>)
  if (p.target) add('target', <>Cible : <Place value={p.target} /></>)
  if (p.building_code) add('building', <>Bâtiment : <EntityLink kind="building" code={p.building_code} /></>)
  if (p.technology_code) add('technology', <>Technologie : <EntityLink kind="technology" code={p.technology_code} /> (niveau {(p.level ?? 0) + 1})</>)
  if (p.defense_code) add('defense', <>Défense : {p.count ?? 0} × <EntityLink kind="defense" code={p.defense_code} /></>)
  if (p.engineers) add('engineers', `${p.engineers} ingénieurs`)
  if (p.min_power) add('power', `Puissance minimale ${formatInteger(p.min_power)}`)
  if (p.hours) add('hours', `Durée ${p.hours} h`)
  if (p.days) add('days', `Durée ${p.days} jours`)
  if (p.radius) add('radius', `Rayon ${p.radius}`)
  if (p.resources) add('resources', <>Ressources : <ResourceList amounts={p.resources} /></>)
  if (p.from && p.to) {
    add('conversion', (
      <>
        <ResourceAmount resource={p.from} amount={p.amount ?? 0} /> → {resourceLabel(p.to)}
        {p.expected ? <> (<ResourceList amounts={p.expected} />)</> : null}
      </>
    ))
  }
  if (p.lost) add('lost', `Défenses perdues : ${Object.entries(p.lost).map(([ code, count ]) => `${count} × ${DefenseTranslations[code as keyof typeof DefenseTranslations]?.name ?? code}`).join(', ')}`)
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
  return (
    <li className={classNames('space-y-2 rounded-sm border p-3', job.taken_by_me ? 'border-amber/60' : 'border-rust/40')} data-job={job.id}>
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="m-0 text-heading text-amber">{job.service_name}</h4>
        <span className="text-caption uppercase tracking-wider text-label">{JOB_STATUS_LABELS[job.status]}</span>
      </header>
      <p className="m-0 text-meta text-label">
        <PlayerLink id={job.requester.id} name={job.requester.name} alliance_tag={job.requester.alliance_tag} /> · {job.requester.delivered} livrée(s), {job.requester.failed} manquée(s)
        {job.taker ? <> · pris par <PlayerLink id={job.taker.id} name={job.taker.name} alliance_tag={job.taker.alliance_tag} /></> : null}
      </p>
      <ul className="m-0 list-none space-y-0.5 p-0 text-meta text-ink">
        {jobParamLines(job).map(line => <li key={line.key}>{line.node}</li>)}
      </ul>
      <p className="m-0 text-meta">
        <ResourceAmount resource="water" amount={job.reward_water} className="text-amber" />
        <span className="text-label"> · <ResourceAmount resource="water" amount={job.payout_water} /> après la taxe de 5 %</span>
        {job.held.plastic + job.held.mushroom + job.held.plasma > 0 ? <span className="text-label"> · en dépôt : <ResourceList amounts={job.held} /></span> : null}
      </p>
      <p className="m-0 text-caption text-muted">
        Publiée <GameTime at={job.posted_at} /> ·{' '}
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
          <ConfirmButton onConfirm={() => abandon.mutate(job.id)} disabled={abandon.isPending} consequence="Vous recevez un avertissement.">
            {GUILD_COPY.abandon}
          </ConfirmButton>
        ) : null}
        {job.status === 'open' && job.mine ? (
          <Button variant="ghost" onClick={() => cancel.mutate(job.id)} disabled={cancel.isPending}>{GUILD_COPY.cancel}</Button>
        ) : null}
      </div>
    </li>
  )
}
