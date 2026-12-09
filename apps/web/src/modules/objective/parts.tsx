import React, { useId, useState } from 'react'
import classNames from 'classnames'
import type { ObjectiveTargetView, ObjectiveView, Resource } from '@eoneom/api-client'

import { useListCities } from '#city/hooks'
import { Button } from '#ui/button'
import { EntityLink, entityName } from '#ui/entity-link'
import { ResourceList } from '#ui/resource/resource-list'
import { OBJECTIVE_COPY } from '#objective/translations'
import { formatInteger } from '#helpers/number'

/** The non-zero resources of a reward, with their icons (shared `ResourceList`, slice 067). */
export const RewardLine: React.FC<{ reward: Partial<Resource>, className?: string }> = ({ reward, className }) => (
  <ResourceList amounts={reward} empty={null} className={classNames('font-mono text-meta text-amber', className)} />
)

/** « Centre de recyclage niv. 2 ». */
const targetLabel = (target: ObjectiveTargetView): string =>
  `${entityName(target)} ${OBJECTIVE_COPY.levelShort(target.level)}`

/** One target as a link to its catalogue detail (slice 078); « ✓ » and « (atteint) » once reached. */
export const ObjectiveTargetLink: React.FC<{ target: ObjectiveTargetView, cityId: string | null, thumb?: boolean }> = ({
  target,
  cityId,
  thumb = false,
}) => {
  const entry = target.kind === 'building'
    ? { kind: 'building' as const, code: target.code }
    : { kind: 'technology' as const, code: target.code }
  return (
    <>
      <EntityLink {...entry} cityId={cityId} thumb={thumb}>{targetLabel(target)}</EntityLink>
      {target.reached ? (
        <>
          {' '}<span aria-hidden className="text-terminal">✓</span>
          <span className="sr-only"> {OBJECTIVE_COPY.reached}</span>
        </>
      ) : null}
    </>
  )
}

/** « À atteindre » (slice 078): the buildings and technologies the objective's condition names, each opening its detail. */
export const ObjectiveTargets: React.FC<{ targets: ObjectiveTargetView[], cityId: string | null }> = ({ targets, cityId }) => {
  if (targets.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="text-caption uppercase tracking-wider text-label">{OBJECTIVE_COPY.targets}</span>
      <ul aria-label={OBJECTIVE_COPY.targets} className="m-0 flex list-none flex-wrap items-center gap-x-4 gap-y-2 p-0">
        {targets.map(target => (
          <li key={`${target.kind}:${target.code}`} className="text-body text-ink">
            <ObjectiveTargetLink target={target} cityId={cityId} thumb />
          </li>
        ))}
      </ul>
    </div>
  )
}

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
