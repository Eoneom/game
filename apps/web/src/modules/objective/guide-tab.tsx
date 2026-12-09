import React from 'react'
import { Link } from '@tanstack/react-router'
import type { GuideStepCode, ObjectiveOverviewDataResponse, ObjectiveTargetView, ObjectiveView } from '@eoneom/api-client'

import { useNow } from '#hook/now'
import { useClaimObjective, useSkipObjective } from '#objective/hooks'
import { ClaimControl, ObjectiveProgress, ObjectiveTargets, RewardLine } from '#objective/parts'
import { catalogueTarget } from '#requirement/link'
import { entityName } from '#ui/entity-link'
import {
  ACHIEVEMENT_COPY,
  GUIDE_STEP_COPY,
  OBJECTIVE_COPY,
  OBJECTIVE_LINK_LABELS,
  type ObjectiveLinkTarget,
  guideStepTitle,
  stepLabel,
} from '#objective/translations'
import { Button } from '#ui/button'

const RouterLink = Link as unknown as React.ComponentType<{
  to: string
  params?: Record<string, string>
  search?: Record<string, string>
  className?: string
  children: React.ReactNode
}>

type GuideLink = { to: string, params?: Record<string, string>, search?: { detail: string }, label: string }

/** The target « Y aller » opens (slice 078): the first one not reached, else the first. */
const guideTarget = (targets: ObjectiveTargetView[]): ObjectiveTargetView | undefined =>
  targets.find(candidate => !candidate.reached) ?? targets[0]

/**
 * Route of a hint's « Y aller »; city pages need a city. The tutorial's last step follows it too (slice 066). With
 * targets (slice 078) it opens the detail of the first target not reached, labelled with its name.
 */
export const guideLink = (
  target: ObjectiveLinkTarget,
  cityId: string | null,
  targets: ObjectiveTargetView[] = []
): GuideLink | null => {
  const named = guideTarget(targets)
  if (named && cityId) {
    const { to, detail } = catalogueTarget(named)
    return { to, params: { cityId }, search: { detail }, label: entityName(named) }
  }
  const page = dockLink(target, cityId)
  return page ? { ...page, label: OBJECTIVE_LINK_LABELS[target] } : null
}

const dockLink = (target: ObjectiveLinkTarget, cityId: string | null): { to: string, params?: Record<string, string> } | null => {
  switch (target) {
  case 'exchange':
    return { to: '/exchange' }
  case 'alliance':
    return { to: '/alliance' }
  case 'guilds':
    return { to: '/guilds' }
  case 'map':
    return cityId ? { to: '/city/$cityId/world/map', params: { cityId } } : null
  case 'building':
  case 'technology':
  case 'troop':
  case 'defense':
    return cityId ? { to: `/city/$cityId/base/${target}`, params: { cityId } } : null
  }
}

/** A step that completed as soon as it opened (its condition already held). */
const isAlreadyDone = (step: ObjectiveView): boolean =>
  step.status === 'completed' && step.completed_at !== null && step.completed_at - step.assigned_at < 1000

const GuideStepCard: React.FC<{ step: ObjectiveView, cityId: string | null }> = ({ step, cityId }) => {
  const now = useNow(30_000)
  const claim = useClaimObjective()
  const skip = useSkipObjective()
  const copy = GUIDE_STEP_COPY[step.code as GuideStepCode]
  const link = copy ? guideLink(copy.link, cityId, step.targets) : null
  const canSkip = step.status === 'active' && step.skippable_at !== null && now >= step.skippable_at

  return (
    <article aria-labelledby="guide-step-title" className="surface-panel space-y-3 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 id="guide-step-title" className="m-0 text-heading text-amber">{guideStepTitle(step.code)}</h3>
        {step.status === 'completed' ? (
          <span className="text-meta font-semibold text-terminal">
            {isAlreadyDone(step) ? OBJECTIVE_COPY.alreadyDone : 'Accompli !'}
          </span>
        ) : null}
      </div>
      {copy ? (
        <p className="m-0 text-body text-ink">
          {copy.hint}
          {link ? (
            <>
              {' '}
              <RouterLink to={link.to} params={link.params} search={link.search} className="text-amber">
                {OBJECTIVE_COPY.goThere} ({link.label})
              </RouterLink>
            </>
          ) : null}
        </p>
      ) : null}
      <ObjectiveTargets targets={step.targets} cityId={cityId} />
      <ObjectiveProgress progress={step.progress} label={`Progression : ${guideStepTitle(step.code)}`} />
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-caption uppercase tracking-wider text-label">{OBJECTIVE_COPY.reward}</span>
        <RewardLine reward={step.reward} />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {step.status === 'completed' ? (
          <ClaimControl
            cityId={cityId}
            askCity
            pending={claim.isPending}
            onClaim={city_id => claim.mutate({ objective_id: step.id, city_id })}
          />
        ) : null}
        {canSkip ? (
          <Button variant="ghost" disabled={skip.isPending} onClick={() => skip.mutate(step.id)}>
            {OBJECTIVE_COPY.skip}
          </Button>
        ) : null}
      </div>
    </article>
  )
}

/** « Guide » tab (slice 052). */
export const GuideTab: React.FC<{ guide: ObjectiveOverviewDataResponse['guide'], cityId: string | null }> = ({ guide, cityId }) => {
  if (guide.finished) {
    return (
      <section className="surface-panel space-y-2 p-4">
        <h3 className="m-0 text-heading text-amber">{OBJECTIVE_COPY.guideFinished}</h3>
        <p className="m-0 text-body text-ink">
          Succès <span className="text-amber">« {ACHIEVEMENT_COPY.guide_complete.name} »</span> obtenu.
        </p>
      </section>
    )
  }

  const current = guide.current
  return (
    <div className="space-y-4">
      {current?.position ? (
        <div className="space-y-1">
          <p className="m-0 text-meta text-label">{stepLabel(current.position.index, current.position.total)}</p>
          <ObjectiveProgress
            progress={{ current: current.position.index - 1, target: current.position.total }}
            label="Avancement du Guide"
          />
        </div>
      ) : null}
      {current ? <GuideStepCard step={current} cityId={cityId} /> : null}
      {guide.closed.length > 0 ? (
        <details className="surface-panel-inset p-3">
          <summary className="cursor-pointer text-meta text-amber-dim">{OBJECTIVE_COPY.closedSteps(guide.done)}</summary>
          <ol className="m-0 mt-2 list-none space-y-1 p-0">
            {guide.closed.map(step => (
              <li key={step.code} className="text-meta text-ink">
                <span aria-hidden className="text-terminal">{step.status === 'claimed' ? '✓ ' : '↷ '}</span>
                {guideStepTitle(step.code)}
                {step.status === 'skipped' ? <span className="text-label"> · {OBJECTIVE_COPY.skipped}</span> : null}
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </div>
  )
}
