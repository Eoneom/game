import React, { useId } from 'react'
import classNames from 'classnames'
import { Link } from '@tanstack/react-router'

import { useLocation } from '#location/context'
import { useLocationActivity } from '#location/activity-hooks'
import { useCountUnreadReports } from '#communication/report/hooks'
import { useCountUnreadMail } from '#communication/mail/hooks'
import { useListIncomingMovements } from '#troop/hooks'
import { useObjectiveOverview } from '#objective/hooks'
import { useJournal } from '#expedition/hooks'
import { useJournalAppearance } from '#journal/appearance'
import { activeEvents, useWorldEvents } from '#world-event/hooks'
import { useGuildOverview } from '#guild/hooks'
import { useOnboarding } from '#onboarding/hooks'
import { DOCK_GROUPS, dockEntryPath, dockVisibility, useDockAppearance } from '#onboarding/dock-reveal'
import { DOCK_ENTRY_LABELS, ONBOARDING_COPY } from '#onboarding/translations'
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
  entry: DockEntryKey
  to: string
  label: string
  current: boolean
  badge?: DockBadge | null
  /** A dot instead of a count (an active world event). */
  dot?: string | null
  /** Revealed and not opened yet: the « Nouveau » plate (slice 066 §3). */
  isNew?: boolean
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

const DockButton: React.FC<DockButtonProps> = ({ entry, to, label, current, badge, dot, isNew = false }) => {
  const id = useId()
  const shownBadge = badge && badge.count > 0 ? badge : null
  const name = [ label, isNew ? ONBOARDING_COPY.newName : null, shownBadge ? `${shownBadge.count} ${shownBadge.label}` : null, dot ?? null ].filter(Boolean).join(', ')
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
              shownBadge.alarm ? 'bg-danger-deep text-ink ring-1 ring-danger' : 'bg-copper text-plate'
            )}
          >
            {shownBadge.count > 99 ? '99+' : shownBadge.count}
          </span>
        ) : dot ? (
          <span aria-hidden className="absolute -right-1 -top-1 z-10 h-2.5 w-2.5 rounded-full bg-danger ring-2 ring-chrome-2" />
        ) : null}
        {isNew ? <span aria-hidden className="dock-new" data-new-tag>{ONBOARDING_COPY.newTag}</span> : null}
      </RouterLink>
      <DockLabel id={`${id}-label`}>{isNew ? `${label} · ${ONBOARDING_COPY.newTag}` : label}</DockLabel>
    </li>
  )
}

/** « Rapports et courrier » (slice 075 §1.3): Courrier when only letters are unread, else the reports. */
const inboxEntryPath = (unreadReports: number, unreadMail: number): string =>
  unreadReports === 0 && unreadMail > 0 ? '/inbox/mail' : '/inbox/report'

const Separator: React.FC = () => <div aria-hidden className="mx-auto my-1 h-px w-8 shrink-0 bg-rust/60" />

/** Outposts show their own three entries, always (an outpost only exists once the player has units). */
const OUTPOST_ENTRIES: readonly DockEntryKey[] = [ 'city', 'troops', 'movements' ]

/**
 * Dock (slices 057 §5, 066 §1): the vertical icon bar on the left in three groups, « Ville », « Suivi » and « Monde »,
 * each a labelled list between thin rules. An entry shows once revealed (`GET /player/onboarding`), at its fixed place,
 * with « Nouveau » until its screen is opened; an empty group is not drawn. Badges come from the queries and WebSocket
 * events that fed the 041 menu; labels show on hover and focus. Outposts show Avant-poste, Troupes and Déplacements.
 * Profil, Console opérateur and Se déconnecter live in the HUD player menu.
 */
export const Dock: React.FC<{ active: DockEntryKey | null }> = ({ active }) => {
  const { cityId, outpostId } = useLocation()
  const onboarding = useOnboarding()
  const visibility = dockVisibility(onboarding)
  useDockAppearance(onboarding.data, { cityId, outpostId })
  const { data: unreadReports = 0 } = useCountUnreadReports()
  const { data: unreadMail = 0 } = useCountUnreadMail()
  const { data: activity } = useLocationActivity()
  const { data: incoming = [] } = useListIncomingMovements()
  const { data: objectives } = useObjectiveOverview()
  const { data: journal } = useJournal()
  useJournalAppearance(journal?.visible)
  const { data: worldEvents } = useWorldEvents()
  const { data: guild } = useGuildOverview()
  const unseenBuildings = useUnseenCount('buildings')
  const unseenTechnologies = useUnseenCount('technologies')
  const unseenTroops = useUnseenCount('troops')
  const unseenDefense = useUnseenCount('defense')

  const eventActive = activeEvents(worldEvents?.current).length > 0
  const finished = (count: number): DockBadge => ({ count, label: 'terminés non vus' })
  const movementsBadge: DockBadge = {
    count: activity?.movements.count ?? 0,
    label: incoming.length ? 'en cours, attaque entrante' : 'en cours',
    alarm: incoming.length > 0,
  }
  // An incoming attack lights Déplacements even without own movements.
  if (incoming.length > 0 && movementsBadge.count === 0) movementsBadge.count = incoming.length

  const badges: Partial<Record<DockEntryKey, DockBadge>> = {
    buildings: finished(unseenBuildings),
    technologies: finished(unseenTechnologies),
    troops: finished(unseenTroops),
    defense: finished(unseenDefense),
    movements: movementsBadge,
    objectives: { count: objectives?.claimable_count ?? 0, label: 'à récupérer' },
    reports: { count: unreadReports + unreadMail, label: 'non lus' },
    journal: { count: journal?.unread_count ?? 0, label: 'fragments non lus' },
    guilds: { count: guild?.taken_jobs ?? 0, label: 'commandes à livrer' },
  }

  const location = { cityId, outpostId }
  const groups = DOCK_GROUPS.map(group => ({
    ...group,
    entries: group.entries.filter(entry => {
      if (group.code === 'city') {
        if (cityId) return visibility.shows(entry)
        return outpostId ? OUTPOST_ENTRIES.includes(entry) : false
      }
      return visibility.shows(entry)
    }),
  })).filter(group => group.entries.length > 0)

  // Above the panel rail (z-20) of the world: the labels overflow onto the panels next to the dock. Below the HUD
  // (z-50), whose location list and resource panel drop over the dock.
  return (
    <nav aria-label="Navigation principale" data-tutorial="dock" className="dock surface-frame relative z-40 flex h-full w-16 shrink-0 flex-col border-r border-rust/70 py-2">
      {groups.map((group, index) => (
        <React.Fragment key={group.code}>
          {index > 0 ? <Separator /> : null}
          <ul aria-label={group.label} className="m-0 flex list-none flex-col items-center gap-1.5 p-0 [@media(max-height:860px)]:gap-0.5">
            {group.entries.map(entry => {
              const to = entry === 'reports' ? inboxEntryPath(unreadReports, unreadMail) : dockEntryPath(entry, location)
              if (!to) return null
              const outpost = !cityId && group.code === 'city'
              return (
                <DockButton
                  key={entry}
                  entry={entry}
                  to={to}
                  label={entry === 'city' && outpost ? 'Avant-poste' : DOCK_ENTRY_LABELS[entry]}
                  current={active === entry}
                  // Outposts keep the colony badges of 057 only for Déplacements.
                  badge={outpost && entry !== 'movements' ? null : badges[entry] ?? null}
                  dot={entry === 'events' && eventActive ? 'événement en cours' : null}
                  isNew={visibility.isNew(entry)}
                />
              )
            })}
          </ul>
        </React.Fragment>
      ))}
    </nav>
  )
}
