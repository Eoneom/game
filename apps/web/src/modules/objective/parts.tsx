import React, { useId, useState } from 'react'
import classNames from 'classnames'
import type { ObjectiveView, Resource } from '@eoneom/api-client'

import { useListCities } from '#city/hooks'
import { Button } from '#ui/button'
import { IconMushroom } from '#ui/icon/mushroom'
import { IconPlasma } from '#ui/icon/plasma'
import { IconPlastic } from '#ui/icon/plastic'
import { IconWater } from '#ui/icon/water'
import { OBJECTIVE_COPY } from '#objective/translations'

const RESOURCE_ICONS: { key: keyof Resource, icon: React.ReactNode, label: string }[] = [
  { key: 'plastic', icon: <IconPlastic />, label: 'plastique' },
  { key: 'mushroom', icon: <IconMushroom />, label: 'champignons' },
  { key: 'plasma', icon: <IconPlasma />, label: 'plasma' },
  { key: 'water', icon: <IconWater />, label: 'eau pure' },
]

/** « ▣ 800 ◍ 800 »: the non-zero resources of a reward. */
export const RewardLine: React.FC<{ reward: Partial<Resource>, className?: string }> = ({ reward, className }) => {
  const entries = RESOURCE_ICONS.filter(({ key }) => (reward[key] ?? 0) > 0)
  if (!entries.length) {
    return null
  }
  return (
    <ul className={classNames('m-0 flex list-none flex-wrap items-center gap-3 p-0', className)}>
      {entries.map(({ key, icon, label }) => (
        <li key={key} className="flex items-center gap-1 font-mono text-meta tabular-nums text-amber">
          <span className="inline-flex text-label">{icon}</span>
          {(reward[key] ?? 0).toLocaleString('fr-FR')}
          <span className="sr-only">{label}</span>
        </li>
      ))}
    </ul>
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
        {progress.current.toLocaleString('fr-FR')} / {progress.target.toLocaleString('fr-FR')}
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
