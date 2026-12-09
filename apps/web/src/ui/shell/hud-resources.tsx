import React, { useEffect, useRef } from 'react'
import classNames from 'classnames'
import { useRouterState } from '@tanstack/react-router'

import type { City, Outpost } from '#types'
import { useNow } from '#hook/now'
import { formatCompact, formatInteger } from '#helpers/number'
import { formatDuration } from '#helpers/duration'
import { getEnergyDisplayStatus } from '#helpers/energy'
import { ResourceIcon } from '#ui/resource/resources'
import { HeaderResourcePanel, RESOURCE_PANEL_ID } from '#ui/header/resources/panel'
import { useResourcePanel } from '#ui/header/resources/context'
import { WAREHOUSE_WARN_RATIO } from '#ui/header/resources/format'

/**
 * Stock `elapsedMs` after the fetch at the net rate, capped by the warehouse. A full store stays put while the rate is
 * positive and goes down when the troop upkeep makes it negative (slice 077 §9).
 */
export const tickedStock = ({ value, perSecond, elapsedMs, capacity }: {
  value: number
  perSecond: number
  elapsedMs: number
  capacity?: number
}): number => {
  const next = Math.max(0, value + perSecond * Math.max(0, elapsedMs) / 1000)
  if (capacity === undefined || capacity <= 0) return next
  if (value >= capacity) return perSecond < 0 ? next : value
  return Math.min(capacity, next)
}

/** The troop upkeep a city pays per real second once charged (slice 077 §1.3), 0 otherwise and for outposts. */
const cityUpkeepPerSecond = (city: Pick<City, 'upkeep'> | null): number =>
  city?.upkeep?.charged ? city.upkeep.mushroom_per_second : 0

/** « (production +93 k/h, entretien −41 k/h) » after the mushroom net rate. */
const upkeepBreakdown = (production: number, upkeep: number): string =>
  `(production ${formatHourlyRate(production)}, entretien ${formatHourlyRate(-upkeep)})`

/** « +640/h », « −12/h ». */
export const formatHourlyRate = (perSecond: number): string => {
  const hourly = Math.round(perSecond * 3600)
  return `${hourly < 0 ? '−' : '+'}${formatCompact(Math.abs(hourly))}/h`
}

interface StockCounterProps {
  name: string
  icon: React.ReactNode
  value: number
  perSecond: number
  /** Extra words after the hourly rate in the tooltip (the mushroom upkeep, slice 077). */
  rateDetail?: string
  capacity?: number
  expanded: boolean
  onToggle: () => void
}

/** Warning triangle in front of a full store's amount. */
const FullMark: React.FC = () => (
  <svg viewBox="0 0 12 12" width="12" height="12" className="mr-1 inline-block align-[-1px]" data-full-mark aria-hidden>
    <path d="M6 1 11 11H1L6 1Z" fill="currentColor" />
    <path d="M6 5v3" stroke="var(--color-plate)" strokeWidth="1.4" strokeLinecap="round" />
    <circle cx="6" cy="9.6" r="0.75" fill="var(--color-plate)" />
  </svg>
)

const counterClass = 'hud-counter relative flex cursor-pointer items-center gap-2 rounded-sm border px-2 py-0.5 text-left transition-colors'

/**
 * One resource: icon, live amount and compact warehouse capacity, hourly rate below, a 2 px fill gauge along the
 * bottom; red and slowly blinking when the store is full.
 */
const StockCounter: React.FC<StockCounterProps> = ({ name, icon, value, perSecond, rateDetail, capacity, expanded, onToggle }) => {
  const full = capacity !== undefined && capacity > 0 && value >= capacity
  const near = !full && capacity !== undefined && capacity > 0 && value >= capacity * WAREHOUSE_WARN_RATIO
  const limited = capacity !== undefined && capacity > 0
  const fillPct = limited ? Math.min(100, Math.max(0, value / capacity * 100)) : 0
  const toFull = capacity !== undefined && capacity > 0 && perSecond > 0 && !full ? (capacity - value) / perSecond : null
  const title = [
    `${name} : ${formatInteger(value)}${capacity !== undefined ? ` / ${formatInteger(capacity)}` : ''}`,
    rateDetail ? `${formatHourlyRate(perSecond)} ${rateDetail}` : formatHourlyRate(perSecond),
    capacity === undefined ? 'stockage illimité' : full ? 'Plein' : toFull !== null ? `plein dans ${formatDuration(toFull)}` : null,
  ].filter(Boolean).join(' · ')

  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={RESOURCE_PANEL_ID}
      title={title}
      data-resource={name}
      data-full={full || undefined}
      className={classNames(
        counterClass,
        full ? 'terminal-lines full-blink border-danger/70 bg-danger-deep/40' : 'border-transparent hover:border-rust/60'
      )}
      onClick={onToggle}
    >
      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center text-label">{icon}</span>
      <span className="flex flex-col leading-none">
        <span aria-hidden className={classNames('font-mono text-body font-medium tabular-nums', full ? 'text-danger' : 'text-amber')}>
          {/* Shape cue next to the red (accessibility pass): a full store is not told by colour alone. */}
          {full ? <FullMark /> : null}
          {formatCompact(Math.floor(value))}
          {limited ? (
            <span className="ml-0.5 text-caption font-normal text-label" data-capacity>/ {formatCompact(capacity)}</span>
          ) : null}
          {near ? <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-danger align-middle" data-warning="near" /> : null}
        </span>
        <span aria-hidden className={classNames('font-mono text-caption tabular-nums', perSecond < 0 ? 'text-danger' : 'text-terminal')}>
          {formatHourlyRate(perSecond)}
        </span>
      </span>
      {limited ? (
        <span aria-hidden className="pointer-events-none absolute inset-x-1 bottom-0 h-0.5 overflow-hidden rounded-full bg-rust/30" data-gauge>
          <span className={classNames('block h-full', full || near ? 'bg-danger' : 'bg-amber')} style={{ width: `${fillPct}%` }} />
        </span>
      ) : null}
      <span className="sr-only">{`${title}${near ? ', entrepôt presque plein' : ''}. Afficher le détail de la production.`}</span>
    </button>
  )
}

const EnergyCounter: React.FC<{ consumption: number, production: number, expanded: boolean, onToggle: () => void }> = ({
  consumption,
  production,
  expanded,
  onToggle,
}) => {
  const status = getEnergyDisplayStatus(consumption, production)
  const surplus = production - consumption
  const title = `Énergie : ${formatInteger(consumption)} consommée / ${formatInteger(production)} produite`
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={RESOURCE_PANEL_ID}
      title={title}
      data-resource="Énergie"
      className={classNames(counterClass, 'border-transparent hover:border-rust/60')}
      onClick={onToggle}
    >
      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center text-label"><ResourceIcon resource="energy" /></span>
      <span className="flex flex-col leading-none">
        <span aria-hidden className={classNames('font-mono text-body font-medium tabular-nums', status === 'danger' ? 'text-danger' : status === 'warn' ? 'text-amber' : 'text-terminal')}>
          {formatCompact(consumption)}/{formatCompact(production)}
        </span>
        <span aria-hidden className={classNames('font-mono text-caption tabular-nums', surplus < 0 ? 'text-danger' : 'text-terminal')}>
          {surplus < 0 ? '−' : '+'}{formatCompact(Math.abs(surplus))} libre
        </span>
      </span>
      <span className="sr-only">{`${title}. Afficher le détail de la production.`}</span>
    </button>
  )
}

interface Props {
  city: City | null
  outpost: Outpost | null
  /** When the location was fetched: the counters tick from there. */
  fetchedAt: number
}

/**
 * HUD resources (slice 057 §4): plastique, champignon, plasma, eau, énergie, ticking every second from the production
 * rate; a click on any counter opens the 041 production breakdown below.
 */
export const HudResources: React.FC<Props> = ({ city, outpost, fetchedAt }) => {
  const { isOpen, close, toggle } = useResourcePanel()
  const now = useNow(1000)
  const pathname = useRouterState({ select: state => state.location.pathname })
  const rootRef = useRef<HTMLDivElement | null>(null)
  const locationKey = city?.id ?? outpost?.id ?? null

  // A route or location change closes the panel; so does a click outside.
  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    close()
  }, [ pathname, locationKey, close ])

  useEffect(() => {
    if (!isOpen) return
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return
      close()
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [ isOpen, close ])

  const location = city ?? outpost
  if (!location) return null
  const elapsedMs = now - fetchedAt
  // Slice 077: the city's upkeep share comes off its mushroom rate once charged.
  const upkeep = cityUpkeepPerSecond(city)
  const mushroomNet = location.earnings_per_second.mushroom - upkeep
  const stock = (key: 'plastic' | 'mushroom' | 'plasma' | 'water', capacity?: number) => tickedStock({
    value: (location as City)[key] ?? 0,
    perSecond: key === 'mushroom' ? mushroomNet : (location.earnings_per_second as City['earnings_per_second'])[key] ?? 0,
    elapsedMs,
    capacity,
  })

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label="Ressources"
      data-tutorial="resources"
      className="relative flex shrink-0 items-center gap-1"
      onKeyDown={event => {
        if (event.key === 'Escape' && isOpen) {
          event.preventDefault()
          close()
        }
      }}
    >
      <StockCounter name="Plastique" icon={<ResourceIcon resource="plastic" />} value={stock('plastic', location.warehouses_capacity.plastic)} perSecond={location.earnings_per_second.plastic} capacity={location.warehouses_capacity.plastic} expanded={isOpen} onToggle={toggle} />
      <StockCounter name="Champignon" icon={<ResourceIcon resource="mushroom" />} value={stock('mushroom', location.warehouses_capacity.mushroom)} perSecond={mushroomNet} rateDetail={upkeep > 0 ? upkeepBreakdown(location.earnings_per_second.mushroom, upkeep) : undefined} capacity={location.warehouses_capacity.mushroom} expanded={isOpen} onToggle={toggle} />
      <StockCounter name="Plasma" icon={<ResourceIcon resource="plasma" />} value={stock('plasma')} perSecond={location.earnings_per_second.plasma} expanded={isOpen} onToggle={toggle} />
      {city ? (
        <>
          {/* Eau pure (slice 035): cities only, unlimited storage. */}
          <StockCounter name="Eau pure" icon={<ResourceIcon resource="water" />} value={stock('water')} perSecond={city.earnings_per_second.water} expanded={isOpen} onToggle={toggle} />
          <EnergyCounter consumption={city.energy_consumption} production={city.energy} expanded={isOpen} onToggle={toggle} />
        </>
      ) : null}
      {isOpen ? <HeaderResourcePanel city={city} outpost={city ? null : outpost} onClose={close} align="left" /> : null}
    </div>
  )
}
