import type { Coordinates, WorldEventView } from '@eoneom/api-client'
import { coverWindow, type CoverWindow, type DriftingRegion, regionAt, towardCompass } from '@server-core/world-event/drift'
import { DRIFT_APPROACH_NOTICE_MS } from '@server-core/world-event/constant/rules'
import { regionShapeContains, type ShapedRegion } from '@server-core/world-event/region-shape'

import { formatGameTime } from '#ui/game-time'
import { WORLD_EVENT_COPY, formatCountdown } from '#world-event/translations'

/**
 * Drifting storms and mists on the web (slice 071): the same pure functions as the server (`@server-core`), fed with
 * the view's start centre, radius, real-time drift and start time. Positions are computed client-side from `now`.
 */

/** The region of an environmental event as the drift functions take it; `null` for other events. */
export const eventRegion = (event: Pick<WorldEventView, 'region'>): DriftingRegion | null => event.region
  ? { center: event.region.center, radius: event.region.radius, drift: event.region.drift }
  : null

/** The cloud as it stands at `now`: at its start centre while announced, moving once started. */
export const eventShapeAt = (event: Pick<WorldEventView, 'region' | 'starts_at'>, now: number): ShapedRegion | null => {
  const region = eventRegion(event)
  return region ? regionAt(region, event.starts_at, now) : null
}

/** The event drifts (a heading and a speed above 0). */
export const isDriftingEvent = (event: Pick<WorldEventView, 'region'>): boolean =>
  Boolean(event.region?.drift && event.region.drift.cells_per_hour > 0)

/** The cell lies under the cloud at `now`. */
export const eventCoversAt = (event: Pick<WorldEventView, 'region' | 'starts_at'>, cell: Coordinates, now: number): boolean => {
  const shape = eventShapeAt(event, now)
  return shape ? regionShapeContains(shape, cell) : false
}

/** When the cloud covers the cell during the event, `null` when never. */
const eventCoverWindow = (event: Pick<WorldEventView, 'region' | 'starts_at' | 'ends_at'>, cell: Coordinates): CoverWindow | null => {
  const region = eventRegion(event)
  return region ? coverWindow(region, event.starts_at, event.ends_at, cell) : null
}

/** « 5 », « 2,5 »: cells per hour, one decimal at most. */
const formatSpeed = (cellsPerHour: number): string => cellsPerHour.toLocaleString('fr-FR', { maximumFractionDigits: 1 })

/** « Se déplace vers le nord-est · 5 cases/h », `null` for a static cloud. */
export const driftLine = (event: Pick<WorldEventView, 'region'>): string | null => {
  const drift = event.region?.drift
  if (!drift || drift.cells_per_hour <= 0) return null
  return `Se déplace ${towardCompass(drift.heading)} · ${formatSpeed(drift.cells_per_hour)} cases/h`
}

/** « vers 16:40 », « demain vers 16:40 »: an approximate moment (the shared game-time wording, 067). */
export const formatApproxTime = (at: number, now: number): string =>
  formatGameTime(at, now).replace(/(^|\s)à (?=\d)/, '$1vers ')

/** « de 14:20 à 19:05 », « de demain 01:10 à demain 03:40 ». */
export const formatWindow = (window: CoverWindow, now: number): string => {
  const bare = (at: number) => formatGameTime(at, now).replace(/(^|\s)à (?=\d)/, '$1')
  return `de ${bare(window.from)} à ${bare(window.to)}`
}

/**
 * The hover line of a drifting cloud over a cell (§6): « Quitte cette case vers 16:40 » while it covers the cell,
 * « Atteint cette case vers 14:20 » when the cell lies ahead on its track; `null` otherwise or for a static cloud.
 */
export const cellDriftLine = (event: WorldEventView, cell: Coordinates, now: number): string | null => {
  if (!isDriftingEvent(event)) return null
  const window = eventCoverWindow(event, cell)
  if (!window) return null
  if (event.status === 'active' && eventCoversAt(event, cell, now)) {
    return window.to < event.ends_at ? `Quitte cette case ${formatApproxTime(window.to, now)}` : null
  }
  return window.from > now ? `Atteint cette case ${formatApproxTime(window.from, now)}` : null
}

/** Drifting clouds that do not cover the cell now but will pass over it (the hover card's « Atteint » lines). */
export const approachingEventsAt = (events: WorldEventView[] | undefined, cell: Coordinates, now: number): WorldEventView[] =>
  (events ?? []).filter(event => isDriftingEvent(event) && !eventCoversAt(event, cell, now) && (eventCoverWindow(event, cell)?.from ?? 0) > now)

interface SettlementWindow {
  name: string
  coordinates: Coordinates
  window: CoverWindow
}

/** The viewer's settlements the cloud will pass over (or covers), in order of arrival (« Passe sur vos emplacements »). */
export const settlementWindows = (
  event: WorldEventView,
  settlements: { name: string, coordinates: Coordinates }[],
  now: number
): SettlementWindow[] => {
  if (!isDriftingEvent(event) || event.status === 'finished' || event.status === 'cancelled') return []
  return settlements
    .flatMap(settlement => {
      const window = eventCoverWindow(event, settlement.coordinates)
      return window && window.to > now ? [ { ...settlement, window } ] : []
    })
    .sort((a, b) => a.window.from - b.window.from)
}

interface WeatherChip {
  key: string
  code: 'radioactive_storm' | 'mist'
  text: string
  /** Covered now (danger) or approaching (warning). */
  covered: boolean
}

/**
 * Dashboard chips of a settlement (§6): « Tempête −30 % · encore 2 h 10 » while a storm covers it, « Tempête dans
 * 1 h 20 » when its window starts within 2 h; « Brume · encore 1 h 05 » / « Brume dans 40 min » for the mist.
 */
export const weatherChips = (events: WorldEventView[] | undefined, cell: Coordinates, now: number): WeatherChip[] =>
  (events ?? []).flatMap((event): WeatherChip[] => {
    if (event.code !== 'radioactive_storm' && event.code !== 'mist') return []
    if (event.status !== 'active' && event.status !== 'announced') return []
    const label = event.code === 'radioactive_storm' ? 'Tempête' : 'Brume'
    const covered = event.status === 'active' && event.starts_at <= now && now < event.ends_at && eventCoversAt(event, cell, now)
    const window = eventCoverWindow(event, cell)
    if (covered) {
      const until = isDriftingEvent(event) && window ? window.to : event.ends_at
      const name = event.code === 'radioactive_storm' ? WORLD_EVENT_COPY.stormChip : label
      return [ { key: event.id, code: event.code, text: `${name} · encore ${formatCountdown(until - now)}`, covered: true } ]
    }
    if (window && window.from > now && window.from - now <= DRIFT_APPROACH_NOTICE_MS) {
      return [ { key: event.id, code: event.code, text: `${label} dans ${formatCountdown(window.from - now)}`, covered: false } ]
    }
    return []
  })
