import React, { useState } from 'react'
import classNames from 'classnames'
import { useNavigate } from '@tanstack/react-router'
import type { WorldEventView } from '@eoneom/api-client'

import { useNow } from '#hook/now'
import { useListCities } from '#city/hooks'
import { useWorldEvents } from '#world-event/hooks'
import { WORLD_EVENT_COPY, bannerLine, bannerPriority, type BannerTone } from '#world-event/translations'

const DISMISSED_KEY = 'eoneom:world-event-banner:dismissed'

const readDismissed = (): string[] => {
  try {
    const raw = window.localStorage.getItem(DISMISSED_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((entry): entry is string => typeof entry === 'string') : []
  } catch {
    return []
  }
}

const writeDismissed = (ids: string[]): void => {
  try {
    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(ids.slice(-50)))
  } catch {
    // Storage unavailable: the banner comes back on the next visit.
  }
}

/** Dismissal key: a status change shows the event again (announced → active). */
const dismissKey = (event: WorldEventView) => `${event.id}:${event.status}`

/** An active horde cannot be hidden. */
export const canDismiss = (event: WorldEventView): boolean => !(event.kind === 'horde' && event.status === 'active')

/** The events the banner shows, highest priority first, without the ones hidden in this browser. */
export const bannerEvents = (events: WorldEventView[], dismissed: string[]): WorldEventView[] => [ ...events ]
  .filter(event => !canDismiss(event) || !dismissed.includes(dismissKey(event)))
  .sort((a, b) => bannerPriority(a) - bannerPriority(b) || a.starts_at - b.starts_at)

const TONE_CLASSES: Record<BannerTone, string> = {
  danger: 'border-danger/60 bg-danger-deep/40 text-ink',
  warning: 'border-copper/60 bg-copper/15 text-ink',
  info: 'border-edge/60 bg-chrome-2 text-ink',
}

const inRegion = (event: WorldEventView, cell: { x: number, y: number }) => Boolean(event.region
  && Math.max(Math.abs(event.region.center.x - cell.x), Math.abs(event.region.center.y - cell.y)) <= event.region.radius)

/** Shell banner (slice 053): one line for the top-priority world event, « +N » and « Détails » to `/events`. */
export const WorldEventBanner: React.FC = () => {
  const { data } = useWorldEvents()
  const { data: cities } = useListCities()
  const now = useNow(1000)
  const navigate = useNavigate()
  const [ dismissed, setDismissed ] = useState<string[]>(readDismissed)
  const shown = bannerEvents(data?.current ?? [], dismissed)
  const top = shown[0]
  if (!top) return null
  const touched = top.kind === 'environment' && (cities?.cities ?? []).some(city => inRegion(top, city.coordinates))
  const { text, tone } = bannerLine(top, now, touched)

  const hide = () => {
    const next = [ ...dismissed, dismissKey(top) ]
    setDismissed(next)
    writeDismissed(next)
  }

  return (
    <div
      role="status"
      className={classNames('world-event-banner relative z-10 flex h-8 shrink-0 items-center gap-3 border-y px-3 text-meta', TONE_CLASSES[tone])}
    >
      <p className="m-0 min-w-0 flex-1 truncate" aria-live="off" title={text}>{text}</p>
      {shown.length > 1 ? (
        <button type="button" className="shrink-0 cursor-pointer text-amber-dim hover:text-amber" onClick={() => navigate({ to: '/events' })}>
          {WORLD_EVENT_COPY.more(shown.length - 1)}
        </button>
      ) : null}
      <button type="button" className="shrink-0 cursor-pointer font-semibold text-amber underline" onClick={() => navigate({ to: '/events' })}>
        {WORLD_EVENT_COPY.details}
      </button>
      {canDismiss(top) ? (
        <button
          type="button"
          aria-label={`${WORLD_EVENT_COPY.hide} : ${text}`}
          className="shrink-0 cursor-pointer text-amber-dim hover:text-amber"
          onClick={hide}
        >
          <span aria-hidden>×</span>
        </button>
      ) : null}
    </div>
  )
}
