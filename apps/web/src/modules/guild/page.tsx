import React, { useState } from 'react'
import classNames from 'classnames'

import { useNow } from '#hook/now'
import { GuildBoard } from '#guild/board'
import { GuildCatalogue } from '#guild/catalogue'
import { useGuildOverview } from '#guild/hooks'
import { MyGuild } from '#guild/my-guild'
import { GUILD_COPY, formatDelay } from '#guild/translations'

type GuildTab = 'guild' | 'catalogue' | 'board'

/** `/guilds` (slice 056 §8): the player's guild or the eight cards, and the board. */
export const GuildsPage: React.FC = () => {
  const { data, isError, refetch } = useGuildOverview()
  const now = useNow(1000)
  const [ selected, setSelected ] = useState<GuildTab | null>(null)
  const member = Boolean(data?.membership.guild_code)
  const tab: GuildTab = selected ?? (member ? 'guild' : 'catalogue')
  const tabs: [GuildTab, string][] = member
    ? [ [ 'guild', GUILD_COPY.tabGuild ], [ 'catalogue', GUILD_COPY.tabCatalogue ], [ 'board', GUILD_COPY.tabBoard ] ]
    : [ [ 'catalogue', GUILD_COPY.tabCatalogue ], [ 'board', GUILD_COPY.tabBoard ] ]
  return (
    <section className="space-y-4">
      <header className="border-b border-rust/50 pb-3">
        <h1 className="m-0 text-page text-amber">{GUILD_COPY.pageTitle}</h1>
      </header>
      {!data ? (
        isError ? (
          <p className="m-0 text-meta text-amber-dim">
            Données indisponibles.{' '}
            <button type="button" className="cursor-pointer text-amber underline" onClick={() => void refetch()}>Réessayer</button>
          </p>
        ) : <p className="m-0 text-meta text-label">Chargement…</p>
      ) : (
        <>
          <div role="tablist" aria-label="Sections des guildes" className="flex gap-2">
            {tabs.map(([ id, label ]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setSelected(id)}
                className={classNames(
                  'cursor-pointer rounded-sm border px-3 py-1 text-meta uppercase tracking-wide',
                  tab === id ? 'border-amber text-amber' : 'border-rust/40 text-amber-dim hover:border-rust'
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 'guild' && member ? <MyGuild overview={data} now={now} /> : null}
          {tab === 'catalogue' ? (
            <div className="space-y-3">
              {!member ? <p className="m-0 text-body text-ink">{GUILD_COPY.noGuild}</p> : null}
              {data.membership.cooldown_ends_at && data.membership.cooldown_ends_at > now ? (
                <p className="m-0 text-meta text-amber-dim">{GUILD_COPY.cooldown} dans {formatDelay(data.membership.cooldown_ends_at - now)}.</p>
              ) : null}
              <GuildCatalogue overview={data} now={now} />
            </div>
          ) : null}
          {tab === 'board' ? <GuildBoard overview={data} now={now} /> : null}
        </>
      )}
    </section>
  )
}
