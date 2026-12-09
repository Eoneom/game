import React from 'react'
import classNames from 'classnames'
import { OutpostType, type ProductionWorldEventLine } from '@eoneom/api-client'

import { formatCompact, formatExactHourly, formatHourlyEarnings, formatInteger } from '#helpers/number'
import { formatDuration } from '#helpers/duration'
import { useGetCity } from '#city/hooks'
import { useGetOutpost } from '#outpost/hooks'
import { Button } from '#ui/button'
import { useResourcePanel } from '#ui/header/resources/context'
import { ResourceIcon } from '#ui/resource/resources'
import type { City, Outpost } from '#types'
import { DashboardCard, queryCardState } from '#location/dashboard/card'
import { useNow } from '#hook/now'
import { useMeteorologyLevel, useWorldEvents } from '#world-event/hooks'
import { weatherChips } from '#world-event/drift'
import { UpkeepProductionLines } from '#troop/upkeep/production-lines'
import { seedLink } from '#world-event/seed-search'
import { WORLD_EVENT_COPY } from '#world-event/translations'
import { usePathNavigate } from '#movement/navigation'

/** Fill from 90 % shows in danger (slice 042). */
const WAREHOUSE_DANGER_PERCENT = 90

interface StockRow {
  key: string
  label: string
  icon: React.ReactNode
  stock: number
  /** Rate per second; `null` → « — » (temporary outpost). */
  rate: number | null
  /** Fill percent; `null` for an unlimited resource (plasma, water). */
  fill: number | null
  /** Seconds until the warehouse is full; `null` → « — ». */
  fullInSeconds: number | null
}

/** Warehouse fill in percent, clamped to 0–100. */
const warehouseFillPercent = (capacity: number, stored: number): number => {
  if (capacity <= 0) return 0
  return Math.min(100, Math.max(0, (stored / capacity) * 100))
}

const fullInLabel = (row: StockRow): string => {
  if (row.fill === null) return '—'
  if (row.fill >= 100) return 'plein'
  if (!row.rate || row.rate <= 0 || row.fullInSeconds === null) return '—'
  return `~${formatDuration(row.fullInSeconds)}`
}

const WarehouseBar: React.FC<{ label: string, fill: number | null }> = ({ label, fill }) => {
  if (fill === null) {
    return <span className="text-meta text-label">illimité</span>
  }
  const percent = Math.round(fill)
  return (
    <span className="flex items-center gap-2">
      <span
        role="progressbar"
        aria-label={`Entrepôt ${label.toLowerCase()}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 min-w-[4rem] flex-1 overflow-hidden rounded-sm bg-chrome"
      >
        <span
          className={classNames('block h-full', fill >= WAREHOUSE_DANGER_PERCENT ? 'bg-danger' : 'bg-amber')}
          style={{ width: `${percent}%` }}
        />
      </span>
      <span className={classNames('w-12 shrink-0 text-right font-mono text-meta tabular-nums', fill >= WAREHOUSE_DANGER_PERCENT ? 'text-danger' : 'text-amber-dim')}>
        {percent} %
      </span>
    </span>
  )
}

const StockTable: React.FC<{ rows: StockRow[] }> = ({ rows }) => (
  <table className="w-full border-collapse text-left">
    <thead>
      <tr className="text-caption uppercase tracking-wider text-label">
        <th scope="col" className="py-1 pr-2 font-medium"><span className="sr-only">Ressource</span></th>
        <th scope="col" className="px-2 py-1 text-right font-medium">Stock</th>
        <th scope="col" className="px-2 py-1 text-right font-medium">Production / h</th>
        <th scope="col" className="px-2 py-1 font-medium">Entrepôt</th>
        <th scope="col" className="py-1 pl-2 text-right font-medium">Plein dans</th>
      </tr>
    </thead>
    <tbody>
      {rows.map(row => (
        <tr key={row.key} className="h-8 border-t border-rust/30">
          <th scope="row" className="py-1 pr-2 text-left text-meta font-normal text-label">
            <span className="flex items-center gap-1">{row.icon} {row.label}</span>
          </th>
          <td className="px-2 py-1 text-right font-mono text-body tabular-nums text-amber" title={formatInteger(row.stock)}>{formatCompact(row.stock)}</td>
          <td className="px-2 py-1 text-right font-mono text-meta tabular-nums text-amber-dim" title={row.rate === null ? undefined : formatExactHourly(row.rate)}>
            {row.rate === null ? '—' : formatHourlyEarnings(row.rate)}
          </td>
          <td className="px-2 py-1"><WarehouseBar label={row.label} fill={row.fill} /></td>
          <td className="py-1 pl-2 text-right font-mono text-meta tabular-nums text-amber-dim">{fullInLabel(row)}</td>
        </tr>
      ))}
    </tbody>
  </table>
)

/**
 * Storm and mist chips of a settlement (slices 053, 071): « Tempête −30 % · encore 2 h 10 » while a cloud covers it,
 * « Tempête dans 1 h 20 » when a drifting one reaches it within 2 h; the same pair for the mist.
 */
const WeatherChips: React.FC<{
  coordinates: { x: number, y: number }
  /** The settlement, for the « Ensemencer » link (slice 076). */
  place: { kind: 'city' | 'outpost', id: string }
  worldEvents?: ProductionWorldEventLine[]
}> = ({ coordinates, place, worldEvents }) => {
  const { data } = useWorldEvents()
  const now = useNow(30_000)
  const meteorology = useMeteorologyLevel()
  const navigate = usePathNavigate()
  // Slice 076: the storm's effective multiplier of this place (Coupole antiradiations).
  const storm = worldEvents?.find(line => line.code === 'radioactive_storm')
  const chips = weatherChips(data?.current, coordinates, now, { stormMultiplier: storm?.multipliers.plastic ?? storm?.multipliers.mushroom })
  if (chips.length === 0) return null
  return (
    <p className="m-0 mb-2 flex flex-wrap items-center gap-2">
      {chips.map(chip => (
        <React.Fragment key={chip.key}>
          <span
            className={classNames(
              'inline-block rounded-sm border px-1.5 py-0.5 text-caption uppercase tracking-wider',
              chip.tone === 'favourable' ? 'border-terminal text-terminal'
                : chip.tone === 'clearing' ? 'border-edge text-label'
                  : chip.covered ? 'border-danger text-danger' : 'border-amber text-amber'
            )}
          >
            {chip.text}
          </span>
          {chip.seedable && meteorology >= 1 ? (
            <button
              type="button"
              className="cursor-pointer text-caption text-amber underline"
              onClick={() => navigate(seedLink(chip.world_event_id, place))}
            >
              {WORLD_EVENT_COPY.seed}
            </button>
          ) : null}
        </React.Fragment>
      ))}
    </p>
  )
}

const DetailButton: React.FC = () => {
  const { open } = useResourcePanel()
  return (
    <Button variant="ghost" className="py-1" onClick={open}>
      Détail de la production
    </Button>
  )
}

const cityRows = (city: City): StockRow[] => [
  {
    key: 'plastic',
    label: 'Plastique',
    icon: <ResourceIcon resource="plastic" />,
    stock: city.plastic,
    rate: city.earnings_per_second.plastic,
    fill: warehouseFillPercent(city.warehouses_capacity.plastic, city.warehouses_capacity.plastic - city.warehouse_space_remaining.plastic),
    fullInSeconds: city.warehouse_full_in_seconds.plastic,
  },
  {
    key: 'mushroom',
    label: 'Champignon',
    icon: <ResourceIcon resource="mushroom" />,
    stock: city.mushroom,
    rate: city.earnings_per_second.mushroom,
    fill: warehouseFillPercent(city.warehouses_capacity.mushroom, city.warehouses_capacity.mushroom - city.warehouse_space_remaining.mushroom),
    fullInSeconds: city.warehouse_full_in_seconds.mushroom,
  },
  { key: 'plasma', label: 'Plasma', icon: <ResourceIcon resource="plasma" />, stock: city.plasma, rate: city.earnings_per_second.plasma, fill: null, fullInSeconds: null },
  { key: 'water', label: 'Eau pure', icon: <ResourceIcon resource="water" />, stock: city.water, rate: city.earnings_per_second.water, fill: null, fullInSeconds: null },
]

/** « Production et entrepôts » (slice 042): stocks, hourly rates, warehouse fill; the breakdown is in the header panel. */
export const CityProductionCard: React.FC<{ cityId: string }> = ({ cityId }) => {
  const query = useGetCity(cityId)
  const city = query.data?.id === cityId ? query.data : undefined

  return (
    <DashboardCard
      title="Production et entrepôts"
      to="/city/$cityId/base/building"
      params={{ cityId }}
      state={queryCardState({ data: city, isError: query.isError })}
      onRetry={() => void query.refetch()}
      action={<DetailButton />}
      className="col-span-2"
    >
      {city ? (
        <>
          <WeatherChips coordinates={city.coordinates} place={{ kind: 'city', id: city.id }} worldEvents={city.world_events} />
          <StockTable rows={cityRows(city)} />
          <UpkeepProductionLines upkeep={city.upkeep} mushroomPerSecond={city.earnings_per_second.mushroom} />
          {city.production_energy_ratio < 1 ? (
            <p className="m-0 mt-2 text-meta text-danger">
              Production réduite à {Math.round(city.production_energy_ratio * 100)} % par manque d&apos;énergie.
            </p>
          ) : null}
        </>
      ) : null}
    </DashboardCard>
  )
}

const outpostRows = (outpost: Outpost): StockRow[] => {
  const permanent = outpost.type === OutpostType.PERMANENT
  return [
    {
      key: 'plastic',
      label: 'Plastique',
      icon: <ResourceIcon resource="plastic" />,
      stock: outpost.plastic,
      rate: permanent ? outpost.earnings_per_second.plastic : null,
      fill: warehouseFillPercent(outpost.warehouses_capacity.plastic, outpost.plastic),
      fullInSeconds: permanent ? outpost.warehouse_full_in_seconds.plastic : null,
    },
    {
      key: 'mushroom',
      label: 'Champignon',
      icon: <ResourceIcon resource="mushroom" />,
      stock: outpost.mushroom,
      rate: permanent ? outpost.earnings_per_second.mushroom : null,
      fill: warehouseFillPercent(outpost.warehouses_capacity.mushroom, outpost.mushroom),
      fullInSeconds: permanent ? outpost.warehouse_full_in_seconds.mushroom : null,
    },
    {
      key: 'plasma',
      label: 'Plasma',
      icon: <ResourceIcon resource="plasma" />,
      stock: outpost.plasma,
      rate: permanent ? outpost.earnings_per_second.plasma : null,
      fill: null,
      fullInSeconds: null,
    },
  ]
}

/** « Stocks et production » of the outpost dashboard: production only once permanent. */
export const OutpostProductionCard: React.FC<{ outpostId: string }> = ({ outpostId }) => {
  const query = useGetOutpost(outpostId)
  const outpost = query.data?.id === outpostId ? query.data : undefined

  return (
    <DashboardCard
      title="Stocks et production"
      state={queryCardState({ data: outpost, isError: query.isError })}
      onRetry={() => void query.refetch()}
      action={<DetailButton />}
      className="col-span-2"
    >
      {outpost ? (
        <>
          <WeatherChips coordinates={outpost.coordinates} place={{ kind: 'outpost', id: outpost.id }} worldEvents={outpost.world_events} />
          <StockTable rows={outpostRows(outpost)} />
        </>
      ) : null}
    </DashboardCard>
  )
}
