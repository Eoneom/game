import React from 'react'
import { Link } from '@tanstack/react-router'
import type { PlayerProfileDataResponse } from '@eoneom/api-client'

import { Button } from '#ui/button'
import { ConfirmButton } from '#ui/confirm-button'
import { formatDay } from '#helpers/transform'
import { allianceDisplayName } from '#alliance/translations'
import { factionColor } from '#faction/color'
import { FactionTranslations } from '#faction/translations'
import { useBlockPlayer, useUnblockPlayer } from '#communication/block/hooks'
import { PROFILE_COPY, achievementName, cityCountLabel, mapShareLabel, territoryCellsLabel } from '#player/translations'

const RouterLink = Link as unknown as React.ComponentType<{
  to: string
  params?: Record<string, string>
  search?: Record<string, string>
  className?: string
  children: React.ReactNode
}>

const linkClass = 'text-amber hover:underline'

/** Faction initial in a ring of the faction colour. */
const FactionEmblem: React.FC<{ profile: PlayerProfileDataResponse }> = ({ profile }) => {
  const name = FactionTranslations[profile.faction_code].name
  return (
    <span
      role="img"
      aria-label={name}
      title={name}
      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 bg-chrome text-title font-semibold"
      style={{ borderColor: factionColor(profile.faction_code), color: factionColor(profile.faction_code) }}
    >
      {name.replace(/^(la |le |l')/i, '').charAt(0).toUpperCase()}
    </span>
  )
}

const ProfileActions: React.FC<{ profile: PlayerProfileDataResponse }> = ({ profile }) => {
  const block = useBlockPlayer()
  const unblock = useUnblockPlayer()
  if (profile.viewer.is_self || profile.system_controlled) {
    return null
  }
  return (
    <div className="flex flex-wrap gap-2">
      <RouterLink
        to="/inbox/mail"
        search={{ view: 'compose', to: profile.name }}
        className="rounded-sm border border-amber/50 px-3 py-1 text-meta font-semibold uppercase tracking-wide text-amber hover:border-amber"
      >
        {PROFILE_COPY.write}
      </RouterLink>
      {profile.viewer.has_blocked ? (
        <Button variant="ghost" disabled={unblock.isPending} onClick={() => unblock.mutate(profile.id)}>
          {PROFILE_COPY.unblock}
        </Button>
      ) : (
        <ConfirmButton
          disabled={block.isPending}
          consequence="Vous ne verrez plus ses lettres ni ses messages."
          onConfirm={() => block.mutate(profile.name)}
        >
          {PROFILE_COPY.block}
        </ConfirmButton>
      )}
    </div>
  )
}

/** Header (slice 054): emblem, `[TAG] Name`, title, actions; faction, alliance, join date and city count. */
export const ProfileIdentity: React.FC<{ profile: PlayerProfileDataResponse }> = ({ profile }) => {
  const details: React.ReactNode[] = [
    <span key="faction">{FactionTranslations[profile.faction_code].name}</span>,
    profile.alliance ? (
      <span key="alliance">
        Alliance{' '}
        <RouterLink to="/alliance/$allianceId" params={{ allianceId: profile.alliance.id }} className={linkClass}>
          {profile.alliance.name} [{profile.alliance.tag}]
        </RouterLink>
      </span>
    ) : <span key="alliance">{PROFILE_COPY.noAlliance}</span>,
    // Slice 056: the guild in the player's faction name and the jobs delivered (public).
    profile.guild ? <span key="guild">{profile.guild.name} · {profile.guild.delivered} commande{profile.guild.delivered > 1 ? 's' : ''} livrée{profile.guild.delivered > 1 ? 's' : ''}</span> : null,
    profile.joined_at !== null ? <span key="joined">Inscrit le {formatDay(profile.joined_at)}</span> : null,
    <span key="cities">{cityCountLabel(profile.city_count)}</span>,
    <span key="territory">{territoryCellsLabel(profile.territory_cells)}</span>,
    profile.map_share !== null ? <span key="map">{mapShareLabel(profile.map_share)}</span> : null,
  ].filter(Boolean)

  return (
    <header className="space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <FactionEmblem profile={profile} />
          <div className="min-w-0">
            <h2 className="m-0 break-words text-heading" style={{ color: factionColor(profile.faction_code) }}>
              {allianceDisplayName(profile.name, profile.alliance?.tag)}
              {profile.title_code ? (
                <span className="ml-2 text-body text-amber-dim">« {achievementName(profile.title_code)} »</span>
              ) : null}
            </h2>
            {profile.system_controlled ? (
              <span className="mt-1 inline-block rounded-sm border border-edge px-2 py-0.5 text-caption uppercase tracking-wider text-label">
                {PROFILE_COPY.systemBadge}
              </span>
            ) : null}
          </div>
        </div>
        <ProfileActions profile={profile} />
      </div>
      <p className="m-0 flex flex-wrap gap-x-2 text-meta text-muted">
        {details.map((detail, index) => (
          <React.Fragment key={index}>
            {index > 0 ? <span aria-hidden>·</span> : null}
            {detail}
          </React.Fragment>
        ))}
      </p>
      {profile.viewer.is_self ? <p className="m-0 text-caption text-label">{PROFILE_COPY.ownNote}</p> : null}
    </header>
  )
}
