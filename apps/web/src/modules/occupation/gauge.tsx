import React from 'react'
import classNames from 'classnames'

import { formatTrend } from '#occupation/format'

interface Props {
  resistance: number
  growth_per_hour: number
  className?: string
}

/** Resistance 0–100 with its trend per hour (slice 070 §5.1); red from 75, the radio alert level. */
export const ResistanceGauge: React.FC<Props> = ({ resistance, growth_per_hour, className }) => {
  const value = Math.round(Math.min(100, Math.max(0, resistance)))
  return (
    <div className={classNames('space-y-1', className)}>
      <p className="m-0 flex justify-between gap-2 text-meta">
        <span className="text-amber-dim">Résistance</span>
        <span className="font-mono tabular-nums text-amber">
          {value} / 100 <span className={growth_per_hour > 0 ? 'text-danger' : 'text-label'}>({formatTrend(growth_per_hour)})</span>
        </span>
      </p>
      <div
        role="meter"
        aria-label="Résistance"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        aria-valuetext={`${value} sur 100, ${formatTrend(growth_per_hour)}`}
        className="h-2 w-full overflow-hidden rounded-sm border border-rust/50 bg-chrome-3"
      >
        <div className={classNames('h-full', value >= 75 ? 'bg-danger' : 'bg-amber')} style={{ width: `${value}%` }} />
      </div>
    </div>
  )
}
