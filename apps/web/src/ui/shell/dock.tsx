import React, { useId } from 'react'
import classNames from 'classnames'
import { Link } from '@tanstack/react-router'

import { useLocation } from '#location/context'
import { useLocationActivity } from '#location/activity-hooks'
import { useLogout } from '#auth/hooks'
import { useCountUnreadReports } from '#communication/report/hooks'
import { useCountUnreadMail } from '#communication/mail/hooks'
import { useObservabilitySession } from '#admin/system-player-observability/hooks'
import { useListIncomingMovements } from '#troop/hooks'
import { useMyAlliance } from '#alliance/hooks'
import { useObjectiveOverview } from '#objective/hooks'
import { useJournal } from '#expedition/hooks'
import { useJournalAppearance } from '#journal/appearance'
import { activeEvents, useWorldEvents } from '#world-event/hooks'
import { useGuildOverview } from '#guild/hooks'
import { useUnseenCount } from '#ui/shell/completion'
import { DockIcon } from '#ui/shell/dock-icons'
import { DockEntryKey } from '#ui/shell/screens'

const RouterLink = Link as unknown as React.ComponentType<{
  to: string
  className?: string
  'aria-current'?: 'page'
  'aria-label'?: string
  'aria-describedby'?: string
  'data-dock-entry'?: string
  children: React.ReactNode
}>

interface DockBadge {
  count: number
  /** Screen reader words after the count (« non lus »). */
  label: string
  /** Red badge (incoming attack on Déplacements); the others are copper. */
  alarm?: boolean
}

interface DockButtonProps {
  entry: DockEntryKey | 'admin'
  to: string
  label: string
  current: boolean
  badge?: DockBadge | null
  /** A dot instead of a count (an active world event). */
  dot?: string | null
}

const buttonClass = 'dock-button frame frame--compact relative flex h-12 w-12 items-center [@media(max-height:860px)]:h-10 [@media(max-height:860px)]:w-10 justify-center no-underline transition-colors hover:no-underline'

/** Label tooltip shown on hover and keyboard focus (`:focus-visible`: a mouse click also focuses the button, which must not keep the label open). */
const DockLabel: React.FC<{ id: string, children: React.ReactNode }> = ({ id, children }) => (
  <span
    id={id}
    role="tooltip"
    className="dock-label frame frame--compact pointer-events-none absolute left-full top-1/2 z-50 ml-3 hidden -translate-y-1/2 whitespace-nowrap px-3 py-1 font-display text-meta text-ink group-hover:block group-has-[:focus-visible]:block"
  >
    {children}
  </span>
)

const DockButton: React.FC<DockButtonProps> = ({ entry, to, label, current, badge, dot }) => {
  const id = useId()
  const shownBadge = badge && badge.count > 0 ? badge : null
  const name = [ label, shownBadge ? `${shownBadge.count} ${shownBadge.label}` : null, dot ?? null ].filter(Boolean).join(', ')
  return (
    <li className="group relative">
      <RouterLink
        to={to}
        aria-current={current ? 'page' : undefined}
        aria-label={name}
        aria-describedby={`${id}-label`}
        data-dock-entry={entry}
        className={classNames(buttonClass, current ? 'frame--lit bg-chrome-3 text-amber' : 'text-amber-dim hover:text-amber')}
      >
        <DockIcon entry={entry} />
        {shownBadge ? (
          <span
            aria-hidden
            className={classNames(
              'absolute -right-1.5 -top-1.5 z-10 min-w-5 rounded-sm px-1 text-center font-mono text-caption leading-5',
              shownBadge.alarm ? 'bg-danger-deep text-ink ring-1 ring-danger' : 'bg-copper/90 text-chrome'
            )}
          >
            {shownBadge.count > 99 ? '99+' : shownBadge.count}
          </span>
        ) : dot ? (
          <span aria-hidden className="absolute -right-1 -top-1 z-10 h-2.5 w-2.5 rounded-full bg-danger ring-2 ring-chrome-2" />
        ) : null}
      </RouterLink>
      <DockLabel id={`${id}-label`}>{label}</DockLabel>
    </li>
  )
}

const Separator: React.FC = () => <li aria-hidden className="mx-auto my-1 h-px w-8 bg-rust/60" />

/**
 * Dock (slice 057 §5): the vertical icon bar on the left, grouped colony / empire / admin, badges from the queries and
 * WebSocket events that fed the 041 menu, labels on hover and focus. Outposts show Ville, Troupes and Déplacements only.
 * The Journal entry appears with the first fragment or world entry (slice 059).
 */
export const Dock: React.FC<{ active: DockEntryKey | null }> = ({ active }) => {
  const { mutate: logout } = useLogout()
  const { cityId, outpostId } = useLocation()
  const { data: unreadReports = 0 } = useCountUnreadReports()
  const { data: unreadMail = 0 } = useCountUnreadMail()
  const { data: observabilitySession } = useObservabilitySession()
  const { data: activity } = useLocationActivity()
  const { data: incoming = [] } = useListIncomingMovements()
  const { data: myAlliance } = useMyAlliance()
  const { data: objectives } = useObjectiveOverview()
  const { data: journal } = useJournal()
  useJournalAppearance(journal?.visible)
  const { data: worldEvents } = useWorldEvents()
  const { data: guild } = useGuildOverview()
  const unseenBuildings = useUnseenCount('buildings')
  const unseenTechnologies = useUnseenCount('technologies')
  const unseenTroops = useUnseenCount('troops')
  const unseenDefense = useUnseenCount('defense')

  const ownPlayerId = myAlliance?.viewer_player_id ?? null
  const eventActive = activeEvents(worldEvents?.current).length > 0
  const finished = (count: number): DockBadge => ({ count, label: 'terminés non vus' })
  const movementsBadge: DockBadge = {
    count: activity?.movements.count ?? 0,
    label: incoming.length ? 'en cours, attaque entrante' : 'en cours',
    alarm: incoming.length > 0,
  }
  // An incoming attack lights Déplacements even without own movements.
  if (incoming.length > 0 && movementsBadge.count === 0) movementsBadge.count = incoming.length

  const location = cityId ? `/city/${cityId}` : outpostId ? `/outpost/${outpostId}` : null

  // Above the panel rail (z-20) of the world: the labels overflow onto the panels next to the dock. Below the HUD
  // (z-50), whose location list and resource panel drop over the dock.
  return (
    <nav aria-label="Navigation principale" className="dock surface-frame relative z-40 flex h-full w-16 shrink-0 flex-col border-r border-rust/70 py-2">
      <ul className="m-0 flex list-none flex-col items-center gap-1.5 p-0 [@media(max-height:860px)]:gap-0.5">
        {cityId ? (
          <>
            <DockButton entry="city" to={`${location}/base/`} label="Ville" current={active === 'city'} />
            <DockButton entry="buildings" to={`${location}/base/building`} label="Bâtiments" current={active === 'buildings'} badge={finished(unseenBuildings)} />
            <DockButton entry="technologies" to={`${location}/base/technology`} label="Technologies" current={active === 'technologies'} badge={finished(unseenTechnologies)} />
            <DockButton entry="troops" to={`${location}/base/troop`} label="Troupes" current={active === 'troops'} badge={finished(unseenTroops)} />
            <DockButton entry="defense" to={`${location}/base/defense`} label="Défense" current={active === 'defense'} badge={finished(unseenDefense)} />
            <DockButton entry="movements" to={`${location}/world/movement`} label="Déplacements" current={active === 'movements'} badge={movementsBadge} />
          </>
        ) : outpostId ? (
          <>
            <DockButton entry="city" to={location ?? '/'} label="Avant-poste" current={active === 'city'} />
            <DockButton entry="troops" to={`${location}/troop`} label="Troupes" current={active === 'troops'} />
            <DockButton entry="movements" to={`${location}/world/movement`} label="Déplacements" current={active === 'movements'} badge={movementsBadge} />
          </>
        ) : null}
        <Separator />
        <DockButton entry="objectives" to="/objectives" label="Objectifs" current={active === 'objectives'} badge={{ count: objectives?.claimable_count ?? 0, label: 'à récupérer' }} />
        <DockButton entry="events" to="/events" label="Événements" current={active === 'events'} dot={eventActive ? 'événement en cours' : null} />
        <DockButton entry="reports" to="/inbox/report" label="Rapports et courrier" current={active === 'reports'} badge={{ count: unreadReports + unreadMail, label: 'non lus' }} />
        {journal?.visible ? <DockButton entry="journal" to="/journal" label="Journal" current={active === 'journal'} badge={{ count: journal.unread_count, label: 'fragments non lus' }} /> : null}
        <DockButton entry="alliance" to="/alliance" label="Alliance" current={active === 'alliance'} />
        <DockButton entry="guilds" to="/guilds" label="Guildes" current={active === 'guilds'} badge={{ count: guild?.taken_jobs ?? 0, label: 'commandes à livrer' }} />
        <DockButton entry="ranking" to="/ranking" label="Classements" current={active === 'ranking'} />
        {ownPlayerId ? <DockButton entry="profile" to={`/player/${ownPlayerId}`} label="Profil" current={active === 'profile'} /> : null}
        <DockButton entry="exchange" to="/exchange" label="Bourse" current={active === 'exchange'} />
      </ul>
      <ul className="m-0 mt-auto flex list-none flex-col items-center gap-1.5 p-0">
        {observabilitySession?.is_admin ? <DockButton entry="admin" to="/admin" label="Console opérateur" current={false} /> : null}
        <li className="group relative">
          <button
            type="button"
            aria-label="Se déconnecter"
            className={classNames(buttonClass, 'cursor-pointer text-amber-dim hover:text-danger')}
            onClick={event => {
              event.preventDefault()
              logout()
            }}
          >
            <DockIcon entry="logout" />
          </button>
          <DockLabel id="dock-logout-label">Se déconnecter</DockLabel>
        </li>
      </ul>
    </nav>
  )
}
