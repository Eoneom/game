import React, { useRef } from 'react'
import classNames from 'classnames'

import { useListCities } from '#city/hooks'
import { useLocation } from '#location/context'
import { useObjectiveOverview } from '#objective/hooks'
import { AchievementsTab } from '#objective/achievements-tab'
import { GuideTab } from '#objective/guide-tab'
import { StoryTab } from '#objective/story-tab'
import { TasksTab } from '#objective/tasks-tab'
import { OBJECTIVE_COPY, OBJECTIVE_TABS, type ObjectiveTab } from '#objective/translations'

const PANEL_ID = 'objectives-panel'
const tabId = (tab: ObjectiveTab) => `objectives-tab-${tab}`

/** The city credited by default: the current one, else the first. */
const useDefaultClaimCity = (): string | null => {
  const { cityId } = useLocation()
  const { data } = useListCities()
  return cityId ?? data?.cities[0]?.id ?? null
}

/** `/objectives` (slice 052): WAI-ARIA tabs Guide / Tâches / Quêtes / Succès, the tab kept in the URL. */
export const ObjectivesPage: React.FC<{ tab: ObjectiveTab, onTabChange: (tab: ObjectiveTab) => void }> = ({ tab, onTabChange }) => {
  const { data: overview, isError, refetch } = useObjectiveOverview()
  const cityId = useDefaultClaimCity()
  const tabRefs = useRef<Partial<Record<ObjectiveTab, HTMLButtonElement | null>>>({})

  const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    const target = event.key === 'Home' ? 0 : event.key === 'End' ? OBJECTIVE_TABS.length - 1 : null
    if (!delta && target === null) return
    event.preventDefault()
    const next = OBJECTIVE_TABS[target ?? (index + delta + OBJECTIVE_TABS.length) % OBJECTIVE_TABS.length].id
    onTabChange(next)
    tabRefs.current[next]?.focus()
  }

  let content: React.ReactNode
  if (tab === 'achievements') {
    content = <AchievementsTab />
  } else if (!overview) {
    content = isError ? (
      <p className="m-0 text-meta text-amber-dim">
        Données indisponibles.{' '}
        <button type="button" className="cursor-pointer text-amber underline" onClick={() => void refetch()}>Réessayer</button>
      </p>
    ) : <p className="m-0 text-meta text-label">Chargement…</p>
  } else if (tab === 'guide') {
    content = <GuideTab guide={overview.guide} cityId={cityId} />
  } else if (tab === 'tasks') {
    content = <TasksTab overview={overview} cityId={cityId} />
  } else {
    content = <StoryTab story={overview.story} cityId={cityId} />
  }

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-baseline justify-between gap-3 border-b border-rust/50 pb-3">
        <h1 className="m-0 text-page text-amber">{OBJECTIVE_COPY.pageTitle}</h1>
        {overview && overview.claimable_count > 0 ? (
          <p className="m-0 text-meta text-label">
            <span className="font-mono text-amber">{overview.claimable_count}</span> {OBJECTIVE_COPY.navBadge}
          </p>
        ) : null}
      </header>
      <div role="tablist" aria-label={OBJECTIVE_COPY.pageTitle} className="flex flex-wrap gap-1">
        {OBJECTIVE_TABS.map(({ id, label }, index) => (
          <button
            key={id}
            ref={element => {
              tabRefs.current[id] = element
            }}
            id={tabId(id)}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls={PANEL_ID}
            tabIndex={tab === id ? 0 : -1}
            onKeyDown={event => onKeyDown(event, index)}
            onClick={() => onTabChange(id)}
            className={classNames(
              'cursor-pointer rounded-sm border px-3 py-1 text-meta uppercase tracking-wider transition',
              tab === id
                ? 'border-amber/50 bg-chrome text-amber'
                : 'border-rust/40 text-amber-dim hover:border-rust hover:text-amber'
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div id={PANEL_ID} role="tabpanel" aria-labelledby={tabId(tab)}>
        {content}
      </div>
    </section>
  )
}
