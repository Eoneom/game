import React from 'react'
import type { ObjectiveView } from '@eoneom/api-client'

import { useClaimObjective } from '#objective/hooks'
import { ClaimControl, ObjectiveProgress, ObjectiveTargets, RewardLine } from '#objective/parts'
import { OBJECTIVE_COPY } from '#objective/translations'
import { LinkifiedText } from '#ui/linkified-text'

type StoryChain = { code: string, title: string, steps: ObjectiveView[], total: number }

/** Story quests grouped by chain, steps in order. */
const storyChains = (quests: ObjectiveView[]): StoryChain[] => {
  const chains = new Map<string, StoryChain>()
  for (const quest of quests) {
    const code = quest.chain_code ?? quest.code
    const chain = chains.get(code) ?? {
      code,
      title: quest.story?.chain_title ?? code,
      steps: [],
      total: quest.position?.total ?? 1,
    }
    chain.steps.push(quest)
    chains.set(code, chain)
  }
  return [ ...chains.values() ].map(chain => ({
    ...chain,
    steps: [ ...chain.steps ].sort((a, b) => (a.position?.index ?? 0) - (b.position?.index ?? 0)),
  }))
}

/** Lore story quests count fragments toward a target that would reveal an arc's size (slice 059 §5). */
const isLoreQuest = (step: Pick<ObjectiveView, 'chain_code'>): boolean => Boolean(step.chain_code?.startsWith('lore_'))

const StoryStep: React.FC<{ step: ObjectiveView, cityId: string | null }> = ({ step, cityId }) => {
  const claim = useClaimObjective()
  const title = step.story?.title ?? step.code

  if (step.status === 'claimed') {
    return (
      <li className="text-meta text-ink">
        <span aria-hidden className="text-terminal">✓ </span>{title}
      </li>
    )
  }
  return (
    <li className="surface-panel-inset space-y-2 p-3">
      <h4 className="m-0 text-body font-semibold text-amber">{title}</h4>
      {step.story?.text ? <p className="m-0 text-body text-ink"><LinkifiedText text={step.story.text} /></p> : null}
      {isLoreQuest(step)
        ? <p className="m-0 text-meta text-label">{OBJECTIVE_COPY.loreFound(step.progress.current)}</p>
        : <ObjectiveProgress progress={step.progress} label={`Progression : ${title}`} />}
      <ObjectiveTargets targets={step.targets} cityId={cityId} />
      <RewardLine reward={step.reward} />
      {step.status === 'completed' ? (
        <ClaimControl
          cityId={cityId}
          askCity
          pending={claim.isPending}
          onClaim={city_id => claim.mutate({ objective_id: step.id, city_id })}
        />
      ) : null}
    </li>
  )
}

/** « Quêtes » tab (slice 052): one block per chain; steps not reached yet stay hidden. */
export const StoryTab: React.FC<{ story: ObjectiveView[], cityId: string | null }> = ({ story, cityId }) => {
  const chains = storyChains(story)
  if (!chains.length) {
    return <p className="m-0 text-body text-label">{OBJECTIVE_COPY.storyEmpty}</p>
  }
  return (
    <div className="space-y-4">
      {chains.map(chain => {
        const reached = Math.max(...chain.steps.map(step => step.position?.index ?? 0))
        const hidden = Math.max(0, chain.total - reached)
        return (
          <section key={chain.code} aria-label={chain.title} className="surface-panel space-y-2 p-4">
            <h3 className="m-0 text-heading text-amber">{chain.title}</h3>
            <ol className="m-0 list-none space-y-2 p-0">
              {chain.steps.map(step => <StoryStep key={step.id} step={step} cityId={cityId} />)}
              {Array.from({ length: hidden }, (_, index) => (
                <li key={`hidden-${index}`} className="text-meta text-label">{OBJECTIVE_COPY.storyHidden}</li>
              ))}
            </ol>
          </section>
        )
      })}
    </div>
  )
}
