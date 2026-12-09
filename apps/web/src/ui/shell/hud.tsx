import React from 'react'
import { Link } from '@tanstack/react-router'
import type { WorldEventView } from '@eoneom/api-client'

import { useNow } from '#hook/now'
import { useLocation } from '#location/context'
import { useGetCity } from '#city/hooks'
import { useGetOutpost } from '#outpost/hooks'
import { useListIncomingMovements } from '#troop/hooks'
import { activeEvents, useWorldEvents } from '#world-event/hooks'
import { WORLD_EVENT_COPY, bannerLine, bannerPriority, formatCountdown, isFavourableEvent, worldEventName } from '#world-event/translations'
import { GuildEmblem } from '#guild/emblem'
import { formatCountdown as formatClock } from '#map/movements'
import { LocationSwitcher } from '#ui/shell/location-switcher'
import { HudResources } from '#ui/shell/hud-resources'
import { formatParisTime, formatResetCountdown, nextDailyResetAt } from '#ui/shell/clock'
import { BugReportButton } from '#communication/bug-report/button'
import { VersionNotice } from '#ui/version/notice'
import { PlayerMenu } from '#ui/shell/player-menu'
import { HudUpkeepBadge } from '#troop/upkeep/badge'

const RouterLink = Link as unknown as React.ComponentType<{
  to: string
  search?: Record<string, string>
  className?: string
  title?: string
  children: React.ReactNode
}>

/** At most this many event badges; the rest is « +N ». */
const MAX_EVENT_BADGES = 2

/** « Nuit des cendres · vague 3/6 », « Tempête radioactive · 3 h 12 ». */
const eventBadgeText = (event: WorldEventView, now: number): string => {
  if (event.kind === 'horde' && event.horde) {
    return `Nuit des cendres · vague ${Math.min(event.horde.wave + 1, event.horde.wave_count)}/${event.horde.wave_count}`
  }
  return `${worldEventName(event)} · ${formatCountdown(event.ends_at - now)}`
}

const WarningIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M12 3 2 21h20L12 3Z" strokeLinejoin="round" />
    <path d="M12 10v5M12 18v.5" strokeLinecap="round" />
  </svg>
)

/** Horde in danger, an Embellie in info (slice 076), the others as before. */
const badgeTone = (event: WorldEventView): string => {
  if (event.kind === 'horde') return 'border-danger/70 bg-danger-deep/40 text-ink'
  return isFavourableEvent(event)
    ? 'border-edge bg-plate text-label hover:text-amber'
    : 'border-copper/70 bg-plate text-amber-dim hover:text-amber'
}

const badgeClass = 'inline-flex shrink-0 items-center gap-1.5 rounded-sm border px-2 py-1 text-caption no-underline hover:no-underline'

/** Active world events (slice 053) as small badges; a click opens Événements. Hidden when none. */
const HudEventBadges: React.FC<{ now: number }> = ({ now }) => {
  const { data } = useWorldEvents()
  const events = [ ...activeEvents(data?.current) ].sort((a, b) => bannerPriority(a) - bannerPriority(b))
  if (!events.length) return null
  const shown = events.slice(0, MAX_EVENT_BADGES)
  return (
    <div className="flex shrink-0 items-center gap-1.5" role="group" aria-label="Événements en cours">
      {shown.map(event => (
        <RouterLink
          key={event.id}
          to="/events"
          title={bannerLine(event, now).text}
          className={`${badgeClass} ${badgeTone(event)}`}
        >
          {isFavourableEvent(event) ? null : <WarningIcon />}
          {eventBadgeText(event, now)}
        </RouterLink>
      ))}
      {events.length > shown.length ? (
        <RouterLink to="/events" className={`${badgeClass} border-edge text-label hover:text-amber`}>
          {WORLD_EVENT_COPY.more(events.length - shown.length)}
        </RouterLink>
      ) : null}
    </div>
  )
}

/** Incoming attacks (slices 030, 041) with the earliest arrival; terminal flicker; hidden below Détection 1. */
const HudIncoming: React.FC<{ now: number }> = ({ now }) => {
  const { cityId, outpostId } = useLocation()
  const { data: movements = [] } = useListIncomingMovements()
  if (!movements.length) return null
  const earliest = Math.min(...movements.map(movement => movement.arrive_at))
  const horde = movements.find(movement => movement.world_event_id)
  const count = movements.length
  const label = `${count} attaque${count > 1 ? 's' : ''} entrante${count > 1 ? 's' : ''}${horde ? ` · ${WORLD_EVENT_COPY.hordeTag(horde.horde_wave)}` : ''}`
  const location = cityId ? `/city/${cityId}` : outpostId ? `/outpost/${outpostId}` : null
  const className = `${badgeClass} terminal-lines terminal-flicker relative border-danger bg-danger-deep/60 font-semibold uppercase tracking-wide text-ink`
  const content = (
    <>
      <WarningIcon />
      <span>{label}</span>
      <span className="font-mono normal-case">{formatClock((earliest - now) / 1000)}</span>
    </>
  )
  return location ? (
    <RouterLink to={`${location}/world/movement`} search={{ tab: 'entrants' }} className={className} title="Attaques entrantes">
      {content}
    </RouterLink>
  ) : <span className={className}>{content}</span>
}

/** Server time (Paris) and the countdown to the daily reset at 04:00. */
const HudClock: React.FC<{ now: number }> = ({ now }) => (
  <div role="group" className="flex shrink-0 flex-col items-end leading-tight" aria-label="Horloge du serveur">
    <span className="font-mono text-heading tabular-nums text-amber" title="Heure du serveur (Paris)">{formatParisTime(now)}</span>
    <span className="font-mono text-caption tabular-nums text-label" title="Remise à zéro quotidienne à 04:00 (Paris)">
      reset {formatResetCountdown(nextDailyResetAt(now) - now)}
    </span>
  </div>
)

/**
 * HUD (slice 057 §4): one 56 px bar across the top — location switcher, live resources, world event and guild boost
 * badges, incoming attacks, « Nouvelle version disponible » (slice 062), game clock, then the player menu (slice 066:
 * Profil, Revoir le tutoriel, Console opérateur, Se déconnecter). No sound toggle (no sound in this slice).
 */
export const Hud: React.FC = () => {
  const now = useNow(1000)
  const { cityId, outpostId } = useLocation()
  const cityQuery = useGetCity(cityId)
  const outpostQuery = useGetOutpost(cityId ? null : outpostId)
  const city = cityQuery.data ?? null
  const outpost = city ? null : outpostQuery.data ?? null
  const fetchedAt = city ? cityQuery.dataUpdatedAt : outpostQuery.dataUpdatedAt

  // Above the dock (z-40) and the panel rail (z-20): the location list and the resource panel drop over them.
  return (
    <header className="hud surface-frame relative z-50 flex h-14 shrink-0 items-center gap-3 border-b border-rust/80 px-3 shadow-[0_4px_14px_rgba(0,0,0,0.45)]">
      <LocationSwitcher />
      <HudResources city={city} outpost={outpost} fetchedAt={fetchedAt || now} />
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
        <HudEventBadges now={now} />
        <GuildEmblem now={now} />
        <HudUpkeepBadge />
        <HudIncoming now={now} />
      </div>
      <VersionNotice />
      <BugReportButton />
      <HudClock now={now} />
      <PlayerMenu />
    </header>
  )
}
