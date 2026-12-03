import React, { useId, useState } from 'react'
import classNames from 'classnames'
import type { ObjectiveView, Resource } from '@eoneom/api-client'

import { useListCities } from '#city/hooks'
import { Button } from '#ui/button'
import { ResourceList } from '#ui/resource/resource-list'
import { OBJECTIVE_COPY } from '#objective/translations'
import { formatInteger } from '#helpers/number'

/** The non-zero resources of a reward, with their icons (shared `ResourceList`, slice 067). */
export const RewardLine: React.FC<{ reward: Partial<Resource>, className?: string }> = ({ reward, className }) => (
  <ResourceList amounts={reward} empty={null} className={classNames('font-mono text-meta text-amber', className)} />
)

/** Progress bar with « current / target ». */
export const ObjectiveProgress: React.FC<{ progress: ObjectiveView['progress'], label: string, compact?: boolean }> = ({
  progress,
  label,
  compact = false,
}) => {
  const ratio = progress.target > 0 ? Math.min(1, progress.current / progress.target) : 0
  return (
    <div className={classNames('flex items-center gap-2', compact ? 'min-w-24' : 'w-full')}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={progress.target}
        aria-valuenow={progress.current}
        className="h-2 flex-1 overflow-hidden rounded-sm border border-rust/50 bg-chrome"
      >
        <div className="h-full bg-gradient-to-r from-copper to-amber" style={{ width: `${Math.round(ratio * 100)}%` }} />
      </div>
      <span className="shrink-0 font-mono text-meta tabular-nums text-ink">
        {formatInteger(progress.current)} / {formatInteger(progress.target)}
      </span>
    </div>
  )
}

/**
 * « Récupérer » (slice 052). With `askCity`, a city select (current city by default) comes before the button;
 * `revealCity` shows it only after a first click (outpost dashboard). Without either, the reward goes to `cityId`.
 */
export const ClaimControl: React.FC<{
  cityId: string | null
  onClaim: (cityId: string) => void
  pending?: boolean
  askCity?: boolean
  revealCity?: boolean
  label?: string
}> = ({ cityId, onClaim, pending = false, askCity = false, revealCity = false, label = OBJECTIVE_COPY.claim }) => {
  const { data } = useListCities()
  const cities = data?.cities ?? []
  const [ revealed, setRevealed ] = useState(false)
  const fallback = cityId && cities.some(city => city.id === cityId) ? cityId : cities[0]?.id ?? cityId
  const [ selected, setSelected ] = useState<string | null>(null)
  const target = selected ?? fallback
  const selectId = useId()
  const showSelect = (askCity || (revealCity && revealed)) && cities.length > 0

  if (revealCity && !revealed) {
    return <Button onClick={() => setRevealed(true)} disabled={pending}>{label}</Button>
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      {showSelect ? (
        <div className="space-y-1">
          <label htmlFor={selectId} className="field-label">{OBJECTIVE_COPY.rewardCity}</label>
          <div className="w-56">
            <select
              id={selectId}
              className="field-input"
              value={target ?? ''}
              onChange={event => setSelected(event.target.value)}
            >
              {cities.map(city => <option key={city.id} value={city.id}>{city.name}</option>)}
            </select>
          </div>
        </div>
      ) : null}
      <Button onClick={() => target && onClaim(target)} disabled={pending || !target}>{label}</Button>
    </div>
  )
}
