import React from 'react'
import type { ObjectiveOverviewDataResponse } from '@eoneom/api-client'

import { DashboardCard, queryCardState } from '#location/dashboard/card'
import { useClaimAllObjectives, useClaimObjective, useObjectiveOverview } from '#objective/hooks'
import { ClaimControl, ObjectiveProgress, RewardLine } from '#objective/parts'
import { OBJECTIVE_COPY, guideStepTitle } from '#objective/translations'

const OBJECTIVES_TASKS_TAB = { tab: 'tasks' }

type StripLocation = { kind: 'city', id: string } | { kind: 'outpost', id: string }

const completed = (tasks: ObjectiveOverviewDataResponse['daily']['tasks']): number =>
  tasks.filter(task => task.status === 'completed' || task.status === 'claimed').length

/**
 * « Objectifs » strip (slice 052) at the top of the city and outpost dashboards: the current Guide step while the
 * line is unfinished, then the day's and week's tasks. On a city the reward goes to that city; on an outpost the
 * button opens the city select.
 */
export const ObjectivesStrip: React.FC<{ location: StripLocation }> = ({ location }) => {
  const query = useObjectiveOverview()
  const claim = useClaimObjective()
  const claimAll = useClaimAllObjectives()
  const overview = query.data
  const cityId = location.kind === 'city' ? location.id : null
  const onOutpost = location.kind === 'outpost'

  let body: React.ReactNode = null
  if (overview && !overview.guide.finished && overview.guide.current) {
    const step = overview.guide.current
    body = (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="m-0 text-body text-ink">
          {step.position ? <span className="text-label">Étape {step.position.index}/{step.position.total} · </span> : null}
          <span className="text-amber">{guideStepTitle(step.code)}</span>
        </p>
        <div className="w-48">
          <ObjectiveProgress compact progress={step.progress} label={`Progression : ${guideStepTitle(step.code)}`} />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-caption uppercase tracking-wider text-label">{OBJECTIVE_COPY.reward}</span>
          <RewardLine reward={step.reward} />
        </div>
        {step.status === 'completed' ? (
          <div className="ml-auto">
            <ClaimControl
              cityId={cityId}
              revealCity={onOutpost}
              pending={claim.isPending}
              onClaim={city_id => claim.mutate({ objective_id: step.id, city_id })}
            />
          </div>
        ) : null}
      </div>
    )
  } else if (overview) {
    const claimable = [
      ...overview.daily.tasks,
      ...overview.weekly.tasks,
      ...overview.rewards,
    ].filter(task => task.status === 'completed').length
    body = (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="m-0 text-body text-ink">
          Tâches du jour <span className="font-mono text-amber">{completed(overview.daily.tasks)} / {overview.daily.tasks.length}</span>
          {' · '}
          Semaine <span className="font-mono text-amber">{completed(overview.weekly.tasks)} / {overview.weekly.tasks.length}</span>
        </p>
        {claimable > 0 ? (
          <div className="ml-auto">
            <ClaimControl
              cityId={cityId}
              revealCity={onOutpost}
              pending={claimAll.isPending}
              label={`${OBJECTIVE_COPY.claim} (${claimable})`}
              onClaim={city_id => claimAll.mutate({ city_id })}
            />
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <DashboardCard
      title={OBJECTIVE_COPY.navEntry}
      to="/objectives"
      search={overview?.guide.finished ? OBJECTIVES_TASKS_TAB : undefined}
      state={queryCardState(query)}
      onRetry={() => void query.refetch()}
      className="col-span-full"
      tutorialAnchor="guide"
    >
      {body}
    </DashboardCard>
  )
}
