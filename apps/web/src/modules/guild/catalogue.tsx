import React from 'react'
import classNames from 'classnames'
import type { GuildCatalogueEntry, GuildOverviewDataResponse } from '@eoneom/api-client'

import { Button } from '#ui/button'
import { useJoinGuild } from '#guild/hooks'
import { EXCLUSIVE_KIND_LABELS, GUILD_COPY, GUILD_GLYPHS } from '#guild/translations'
import { ResourceAmount } from '#ui/resource/resource-amount'

/** One guild of the catalogue (slice 056 §8): faction name, domain, passive, boost, exclusives and services. */
const GuildCard: React.FC<{
  guild: GuildCatalogueEntry
  canJoin: boolean
  current: boolean
}> = ({ guild, canJoin, current }) => {
  const join = useJoinGuild()
  return (
    <li
      className={classNames(
        'flex flex-col gap-3 rounded-sm border p-3',
        current ? 'border-amber/70 bg-chrome' : 'border-rust/40 bg-chrome-2/80'
      )}
      data-guild={guild.code}
    >
      <header className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-sm border border-rust/60 text-title text-amber" aria-hidden>
          {GUILD_GLYPHS[guild.code]}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="m-0 text-heading text-amber">{guild.name}</h3>
          <p className="m-0 text-caption uppercase tracking-wider text-label">{guild.neutral_name} · {guild.domain} · {guild.members} {GUILD_COPY.members}</p>
        </div>
      </header>
      <p className="m-0 text-meta italic text-amber-dim">{guild.description}</p>
      <dl className="m-0 grid grid-cols-1 gap-1 text-meta">
        <div><dt className="inline text-label">{GUILD_COPY.passive} : </dt><dd className="inline m-0 text-ink">{guild.passive}</dd></div>
        <div><dt className="inline text-label">{GUILD_COPY.boost} : </dt><dd className="inline m-0 text-ink">{guild.boost}</dd></div>
      </dl>
      <div>
        <h4 className="m-0 text-caption uppercase tracking-wider text-label">{GUILD_COPY.exclusives}</h4>
        <ul className="m-0 mt-1 list-none space-y-1 p-0">
          {guild.exclusives.map(exclusive => (
            <li key={exclusive.code} className="text-meta">
              <span className="text-amber">{exclusive.name}</span>
              <span className="text-label"> · {EXCLUSIVE_KIND_LABELS[exclusive.kind]}</span>
              <p className="m-0 text-caption text-muted">{exclusive.effect}</p>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h4 className="m-0 text-caption uppercase tracking-wider text-label">{GUILD_COPY.services}</h4>
        <ul className="m-0 mt-1 list-none space-y-1 p-0">
          {guild.services.map(service => (
            <li key={service.code} className="text-meta">
              <span className="text-amber">{service.name}</span>
              <span className="text-label"> · dès <ResourceAmount resource="water" amount={service.min_reward} /></span>
              <p className="m-0 text-caption text-muted">{service.description}</p>
            </li>
          ))}
        </ul>
      </div>
      {canJoin ? (
        <Button onClick={() => join.mutate(guild.code)} disabled={join.isPending}>{GUILD_COPY.join}</Button>
      ) : null}
    </li>
  )
}

/** The eight guilds; « Rejoindre » for a player without guild once the cooldown is over. */
export const GuildCatalogue: React.FC<{ overview: GuildOverviewDataResponse, now: number }> = ({ overview, now }) => {
  const { membership } = overview
  const cooling = membership.cooldown_ends_at !== null && membership.cooldown_ends_at > now
  const canJoin = membership.guild_code === null && !cooling
  return (
    <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 @[48rem]:grid-cols-2 @[80rem]:grid-cols-3">
      {overview.guilds.map(guild => (
        <GuildCard key={guild.code} guild={guild} canJoin={canJoin} current={membership.guild_code === guild.code} />
      ))}
    </ul>
  )
}
