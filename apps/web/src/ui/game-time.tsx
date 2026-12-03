import React, { useSyncExternalStore } from 'react'

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS
/** Past moments read « il y a N j » for a week, then as a date. */
const RELATIVE_DAYS = 7
const REFRESH_MS = 30_000

const pad = (value: number): string => String(value).padStart(2, '0')

const clock = (date: Date): string => `${pad(date.getHours())}:${pad(date.getMinutes())}`

const startOfDay = (date: Date): number => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()

/** Whole calendar days from `now` to `at`, in local time (0 today, 1 tomorrow, −1 yesterday). */
const calendarDays = (at: Date, now: Date): number => Math.round((startOfDay(at) - startOfDay(now)) / DAY_MS)

/** « le 3 déc. », with the year when it is not the current one (« le 3 déc. 2025 »). */
const day = (date: Date, now: Date): string =>
  `le ${date.toLocaleDateString('fr-FR', date.getFullYear() === now.getFullYear()
    ? { day: 'numeric', month: 'short' }
    : { day: 'numeric', month: 'short', year: 'numeric' })}`

/**
 * The visible wording of a game moment (slice 067 §3.4), in browser local time. Past: « à l'instant », « il y a 5 min »,
 * « il y a 3 h », « il y a 2 j », then « le 3 déc. ». Future: « à 14:32 », « demain à 14:32 », « le 5 déc. à 14:32 ».
 * Also the text-only form (radio messages).
 */
export const formatGameTime = (at: number, now: number): string => {
  const date = new Date(at)
  const today = new Date(now)
  const elapsed = now - at
  if (elapsed >= 0) {
    if (elapsed < MINUTE_MS) return 'à l’instant'
    if (elapsed < HOUR_MS) return `il y a ${Math.floor(elapsed / MINUTE_MS)} min`
    if (elapsed < DAY_MS) return `il y a ${Math.floor(elapsed / HOUR_MS)} h`
    const days = Math.floor(elapsed / DAY_MS)
    return days < RELATIVE_DAYS ? `il y a ${days} j` : day(date, today)
  }
  const days = calendarDays(date, today)
  if (days === 0) return `à ${clock(date)}`
  if (days === 1) return `demain à ${clock(date)}`
  return `${day(date, today)} à ${clock(date)}`
}

/** « 3 décembre 2026 à 14:32 »: the exact moment, for the tooltip. */
export const formatGameTimeTitle = (at: number): string => {
  const date = new Date(at)
  return `${date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })} à ${clock(date)}`
}

/* One shared ticker for every GameTime on screen (`useNow(30_000)`, slice 067). */
const listeners = new Set<() => void>()
/** Rounded to the second so that reads within one render agree. */
const tick = (): number => Math.floor(Date.now() / 1000) * 1000
let current = tick()
let timer: ReturnType<typeof setInterval> | undefined

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  if (!timer) {
    current = tick()
    timer = setInterval(() => {
      current = tick()
      listeners.forEach(notify => notify())
    }, REFRESH_MS)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && timer) {
      clearInterval(timer)
      timer = undefined
    }
  }
}

/** Without a running ticker (first mount), read the clock afresh. */
const getSnapshot = (): number => {
  if (!timer) current = tick()
  return current
}

const useSharedNow = (): number => useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

interface Props {
  /** The moment, in ms. */
  at: number
  className?: string
}

/** A dated moment of the game: relative or clock wording, the exact date in `title` (slice 067 §3.4). */
export const GameTime: React.FC<Props> = ({ at, className }) => {
  const now = useSharedNow()
  return (
    <time dateTime={new Date(at).toISOString()} title={formatGameTimeTitle(at)} className={className}>
      {formatGameTime(at, now)}
    </time>
  )
}
