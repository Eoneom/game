import React from 'react'
import classNames from 'classnames'
import type { ObjectiveOverviewDataResponse, ObjectiveView } from '@eoneom/api-client'

import { formatDuration } from '#helpers/duration'
import { useNow } from '#hook/now'
import { useClaimAllObjectives, useClaimObjective, useRerollTask } from '#objective/hooks'
import { ClaimControl, ObjectiveProgress, ObjectiveTargets, RewardLine } from '#objective/parts'
import {
  OBJECTIVE_COPY,
  expiresInLabel,
  objectiveTitle,
  taskDescription,
} from '#objective/translations'

/** Completed, unclaimed tasks warn during the last hours of their period. */
const EXPIRY_WARNING_MS = 4 * 60 * 60 * 1000

const TaskCard: React.FC<{
  task: ObjectiveView
  cityId: string | null
  canReroll: boolean
  now: number
}> = ({ task, cityId, canReroll, now }) => {
  const claim = useClaimObjective()
  const reroll = useRerollTask()
  const title = objectiveTitle(task)
  const expiresSoon = task.status === 'completed' && task.expires_at !== null && task.expires_at - now <= EXPIRY_WARNING_MS

  return (
    <li className={classNames(
      'surface-panel flex flex-col gap-2 p-3',
      task.status === 'claimed' && 'opacity-80'
    )}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="m-0 text-body font-semibold text-amber">{title}</h4>
          {task.kind === 'daily' || task.kind === 'weekly' ? (
            <p className="m-0 text-meta text-ink">{taskDescription(task.code, task.progress.target)}</p>
          ) : null}
        </div>
        {canReroll && task.status === 'active' ? (
          <button
            type="button"
            aria-label={`${OBJECTIVE_COPY.reroll} : ${title}`}
            title={OBJECTIVE_COPY.reroll}
            disabled={reroll.isPending}
            onClick={() => reroll.mutate(task.id)}
            className="shrink-0 cursor-pointer rounded-sm border border-rust/50 px-2 py-0.5 text-body text-amber-dim hover:border-amber/50 hover:text-amber disabled:opacity-40"
          >
            <span aria-hidden>⟳</span>
          </button>
        ) : null}
      </div>
      <ObjectiveTargets targets={task.targets} cityId={cityId} />
      {task.kind !== 'reward' ? <ObjectiveProgress progress={task.progress} label={`Progression : ${title}`} /> : null}
      <RewardLine reward={task.reward} />
      <div className="flex flex-wrap items-end justify-between gap-2">
        {task.status === 'completed' ? (
          <ClaimControl
            cityId={cityId}
            askCity
            pending={claim.isPending}
            onClaim={city_id => claim.mutate({ objective_id: task.id, city_id })}
          />
        ) : task.status === 'claimed' ? (
          <span className="text-meta text-terminal">{OBJECTIVE_COPY.claimed}</span>
        ) : <span />}
        {expiresSoon && task.expires_at !== null ? (
          <span className="text-meta text-danger">{expiresInLabel(task.expires_at - now)}</span>
        ) : null}
      </div>
    </li>
  )
}

const TaskSection: React.FC<{
  title: string
  resetAt: number
  tasks: ObjectiveView[]
  cityId: string | null
  canReroll: boolean
  now: number
}> = ({ title, resetAt, tasks, cityId, canReroll, now }) => (
  <section aria-label={title} className="space-y-2">
    <h3 className="m-0 flex flex-wrap items-baseline gap-2 text-heading text-amber">
      {title}
      <span className="text-meta font-normal text-label">
        Renouvelées dans {formatDuration((resetAt - now) / 1000)}
      </span>
    </h3>
    {tasks.length === 0 ? (
      <p className="m-0 text-meta text-label">{OBJECTIVE_COPY.noTask}</p>
    ) : (
      <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 @[48rem]:grid-cols-3">
        {tasks.map(task => (
          <TaskCard key={task.id} task={task} cityId={cityId} canReroll={canReroll} now={now} />
        ))}
      </ul>
    )}
  </section>
)

/** « Tâches » tab (slice 052): today's and this week's tasks, then world event rewards. */
export const TasksTab: React.FC<{ overview: ObjectiveOverviewDataResponse, cityId: string | null }> = ({ overview, cityId }) => {
  const now = useNow(30_000)
  const claimAll = useClaimAllObjectives()
  const claimable = [
    ...overview.daily.tasks,
    ...overview.weekly.tasks,
    ...overview.rewards,
  ].filter(objective => objective.status === 'completed')

  return (
    <div className="space-y-5">
      {claimable.length >= 2 ? (
        <ClaimControl
          cityId={cityId}
          askCity
          pending={claimAll.isPending}
          label={`${OBJECTIVE_COPY.claimAll} (${claimable.length})`}
          onClaim={city_id => claimAll.mutate({ city_id })}
        />
      ) : null}
      <TaskSection
        title={OBJECTIVE_COPY.today}
        resetAt={overview.daily.period_end}
        tasks={overview.daily.tasks}
        cityId={cityId}
        canReroll={overview.daily.reroll_available}
        now={now}
      />
      <TaskSection
        title={OBJECTIVE_COPY.thisWeek}
        resetAt={overview.weekly.period_end}
        tasks={overview.weekly.tasks}
        cityId={cityId}
        canReroll={false}
        now={now}
      />
      {overview.rewards.length > 0 ? (
        <section aria-label={OBJECTIVE_COPY.eventRewards} className="space-y-2">
          <h3 className="m-0 text-heading text-amber">{OBJECTIVE_COPY.eventRewards}</h3>
          <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 @[48rem]:grid-cols-3">
            {overview.rewards.map(reward => (
              <TaskCard key={reward.id} task={reward} cityId={cityId} canReroll={false} now={now} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
