import React from 'react'
import { Link } from '@tanstack/react-router'

import { LayoutPage } from '#ui/layout/page'
import { formatDate } from '#helpers/transform'
import { translateError } from '#helpers/error-translations'
import { useAllianceDetails } from '#alliance/hooks'
import { AllianceRoleLabels, allianceDisplayName } from '#alliance/translations'
import { FactionTranslations } from '#faction/translations'
import { PlayerLink } from '#player/link'
import { LinkifiedText } from '#ui/linkified-text'

const AnyLink = Link as React.ComponentType<{
  to: string
  search?: Record<string, string>
  className?: string
  children: React.ReactNode
}>

/**
 * Public view of an alliance (slice 033 `GET /alliance/:alliance_id`), opened from the rankings (slice 034) and
 * profiles; members link to their profiles (slice 054).
 */
export const AlliancePublicView: React.FC<{ allianceId: string }> = ({ allianceId }) => {
  const { data, isPending, error } = useAllianceDetails(allianceId)

  let content: React.ReactNode = <p className="m-0 text-body text-label">Chargement…</p>
  if (error) {
    content = <p role="alert" className="m-0 text-body text-danger">{translateError(error.message)}</p>
  } else if (!isPending && data) {
    content = (
      <div className="space-y-3">
        <header className="space-y-1">
          <h2 className="m-0 text-heading text-amber">{allianceDisplayName(data.name, data.tag)}</h2>
          <p className="m-0 text-meta text-label">
            {FactionTranslations[data.faction_code].name} — {data.member_count} membre{data.member_count > 1 ? 's' : ''} — fondée le {formatDate(data.created_at)}
          </p>
        </header>
        {data.chef && (
          <p className="m-0 text-body text-amber-dim">
            Chef : <PlayerLink id={data.chef.id} name={data.chef.name} />
          </p>
        )}
        {data.description
          ? <p className="m-0 whitespace-pre-wrap text-body text-amber-dim"><LinkifiedText text={data.description} /></p>
          : <p className="m-0 text-body text-label">Pas de description.</p>}
        <section aria-labelledby="alliance-public-members" className="space-y-1">
          <h3 id="alliance-public-members" className="m-0 text-caption uppercase tracking-wider text-label">Membres</h3>
          <ul className="m-0 list-none space-y-0.5 p-0">
            {data.members.map(member => (
              <li key={member.player_id} className="flex items-baseline gap-2 text-body">
                <PlayerLink id={member.player_id} name={member.name} />
                <span className="text-caption uppercase tracking-wider text-label">{AllianceRoleLabels[member.role]}</span>
              </li>
            ))}
          </ul>
        </section>
        <AnyLink to="/ranking" search={{ kind: 'alliance' }} className="text-meta text-amber-dim hover:text-amber hover:underline">
          ← Classement des alliances
        </AnyLink>
      </div>
    )
  }

  return <LayoutPage>{content}</LayoutPage>
}
