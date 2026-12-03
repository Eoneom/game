import React, { useState } from 'react'
import { GuildCode, type GuildOverviewDataResponse, type GuildServiceCode } from '@eoneom/api-client'

import { useGuildBoard } from '#guild/hooks'
import { GuildJobCard } from '#guild/job-card'
import { GuildJobForm } from '#guild/job-form'
import { CitySelect, useDefaultCityId } from '#guild/my-guild'
import { GUILD_COPY } from '#guild/translations'
import { EmptyState } from '#ui/state'

/** The board tab (§8): any guild of the faction (to post), its open jobs, « Mes commandes ». */
export const GuildBoard: React.FC<{ overview: GuildOverviewDataResponse, now: number }> = ({ overview, now }) => {
  const [ guildCode, setGuildCode ] = useState<GuildCode>(overview.membership.guild_code ?? GuildCode.BUILDERS)
  const [ filter, setFilter ] = useState<GuildServiceCode | ''>('')
  const defaultCity = useDefaultCityId()
  const [ payoutCity, setPayoutCity ] = useState('')
  const { data, isError, refetch } = useGuildBoard(guildCode)
  const guild = overview.guilds.find(entry => entry.code === guildCode)
  const open = (data?.open ?? []).filter(job => !filter || job.service_code === filter)
  const mine = [ ...(data?.taken ?? []), ...(data?.posted ?? []) ]
    .filter((job, index, all) => all.findIndex(other => other.id === job.id) === index)
    .sort((left, right) => right.posted_at - left.posted_at)
  const payout = payoutCity || defaultCity
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-block w-64">
          <select aria-label="Guilde" className="field-input" value={guildCode} onChange={event => {
            setGuildCode(event.target.value as GuildCode)
            setFilter('')
          }}>
            {overview.guilds.map(entry => <option key={entry.code} value={entry.code}>{entry.name}</option>)}
          </select>
        </span>
        {guild ? (
          <span className="inline-block w-56">
            <select aria-label="Service" className="field-input" value={filter} onChange={event => setFilter(event.target.value as GuildServiceCode | '')}>
              <option value="">Tous les services</option>
              {guild.services.map(service => <option key={service.code} value={service.code}>{service.name}</option>)}
            </select>
          </span>
        ) : null}
        {overview.membership.guild_code === guildCode ? (
          <span className="flex items-center gap-2 text-meta text-label">Récompense vers <CitySelect value={payout} onChange={setPayoutCity} label="Ville qui reçoit la récompense" /></span>
        ) : null}
      </div>
      {isError ? (
        <p className="m-0 text-meta text-amber-dim">Données indisponibles. <button type="button" className="cursor-pointer text-amber underline" onClick={() => void refetch()}>Réessayer</button></p>
      ) : null}
      <section aria-labelledby="guild-open" className="space-y-2">
        <h2 id="guild-open" className="m-0 text-title text-amber">{GUILD_COPY.open}</h2>
        {open.length === 0 ? <EmptyState>{GUILD_COPY.emptyBoard}</EmptyState> : (
          <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 @[64rem]:grid-cols-2">
            {open.map(job => <GuildJobCard key={job.id} job={job} overview={overview} now={now} payoutCityId={payout} />)}
          </ul>
        )}
      </section>
      {guild ? <GuildJobForm key={guild.code} guild={guild} /> : null}
      <section aria-labelledby="guild-mine" className="space-y-2">
        <h2 id="guild-mine" className="m-0 text-title text-amber">{GUILD_COPY.mine}</h2>
        {mine.length === 0 ? <EmptyState>Aucune commande.</EmptyState> : (
          <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 @[64rem]:grid-cols-2">
            {mine.map(job => <GuildJobCard key={job.id} job={job} overview={overview} now={now} payoutCityId={payout} />)}
          </ul>
        )}
      </section>
    </div>
  )
}
