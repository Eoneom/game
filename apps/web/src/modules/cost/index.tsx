import React from 'react'
import classNames from 'classnames'

import { formatDuration } from '#helpers/duration'
import { IconDuration } from '#ui/icon/duration'
import { ResourceAmount } from '#ui/resource/resource-amount'
import { ResourceKey } from '#ui/resource/resources'
import { useGetCity } from '#city/hooks'

interface Props {
  cityId: string
  plastic: number
  mushroom: number
  plasma?: number
  duration: number
  action?: React.ReactNode
}

const chipClass = 'rounded-sm border px-2 py-1.5 font-mono text-body'

/** One cost chip: the amount against the city's stock, red with « manque N » when short (slice 067 §2.3). */
const CostResource: React.FC<{ resource: ResourceKey, amount: number, available?: number }> = ({ resource, amount, available }) => {
  const short = available !== undefined && amount > available
  return (
    <li className={classNames(chipClass, short ? 'border-danger/60 bg-danger-deep/25' : 'border-terminal/40 bg-chrome/60')}>
      <ResourceAmount resource={resource} amount={amount} available={available} className={short ? undefined : 'text-terminal'} />
    </li>
  )
}

export const Cost: React.FC<Props> = ({ cityId, plastic, mushroom, plasma = 0, duration, action }) => {
  const { data: city } = useGetCity(cityId)

  return (
    <div className="space-y-2">
      <h3 className="m-0 text-caption uppercase tracking-wider text-label">Coût</h3>
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        <CostResource resource="plastic" amount={plastic} available={city?.plastic} />
        <CostResource resource="mushroom" amount={mushroom} available={city?.mushroom} />
        {plasma > 0 ? <CostResource resource="plasma" amount={plasma} available={city?.plasma} /> : null}
        <li className={classNames(chipClass, 'flex items-center gap-1.5 border-rust/50 bg-chrome/60 text-amber')}>
          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center text-label"><IconDuration /></span>
          <span className="sr-only">Durée : </span>
          {formatDuration(duration, 'precise')}
        </li>
      </ul>
      {action}
    </div>
  )
}
