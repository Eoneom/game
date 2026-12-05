import React, { useMemo } from 'react'
import { RESEARCH_QUEUE_LIMIT } from '@eoneom/api-client'

import { projectResearchQueueLevels } from '#technology/queue-levels'
import { TechnologyTranslations } from '#technology/translations'
import { technologyImageSrc } from '#technology/image'
import { Button } from '#ui/button'
import { ConfirmButton } from '#ui/confirm-button'
import { CountdownProgress } from '#ui/countdown-progress'
import { EntityThumb } from '#ui/entity-thumb'
import { QueuePanel } from '#ui/queue-panel'
import { QueueItemTiming } from '#ui/queue-item-timing'
import { SortableQueueList } from '#ui/sortable-queue-list'
import { useCountdownProgress } from '#hook/countdown-progress'
import {
  useListTechnologies,
  useCancelTechnology,
  useCancelQueuedTechnologyResearch,
  useReorderTechnologyQueue
} from '#technology/hooks'
import { TechnologyItem } from '#types'

interface Props {
  cityId: string
}

/** « Recherche » queue panel above the technology grid (player-wide, city name per row). */
export const TechnologyQueuePanel: React.FC<Props> = ({ cityId }) => {
  const { data } = useListTechnologies({ cityId })
  const technologies = useMemo(() => data?.technologies ?? [], [ data?.technologies ])
  const researchQueue = useMemo(() => data?.research_queue ?? [], [ data?.research_queue ])
  const cancelTechnology = useCancelTechnology()
  const cancelQueued = useCancelQueuedTechnologyResearch()
  const reorderQueue = useReorderTechnologyQueue()

  const inProgress = technologies.find(
    (t): t is Extract<TechnologyItem, { research_at: number }> => 'research_at' in t
  )

  const queuedWithLevels = useMemo(
    () => projectResearchQueueLevels({
      technologies,
      research_queue: researchQueue
    }),
    [ technologies, researchQueue ]
  )

  const { remainingSeconds, elapsedProgress } = useCountdownProgress({
    onDone: () => undefined,
    endAt: inProgress?.research_at,
    startAt: inProgress?.research_started_at
  })

  const queueDepth = `${researchQueue.length}/${RESEARCH_QUEUE_LIMIT}`

  return (
    <QueuePanel
      title="Recherche"
      depth={queueDepth}
      empty={!inProgress ? 'Aucune recherche en cours' : undefined}
      active={inProgress ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
          <EntityThumb
            size="md"
            src={technologyImageSrc(inProgress.code)}
            alt=""
          />
          <div className="min-w-0 flex-1 space-y-2">
            <p className="m-0 text-body text-amber">
              {TechnologyTranslations[inProgress.code].name}{' '}
              <span className="text-label">→ niveau {inProgress.level + 1}</span>
            </p>
            <CountdownProgress
              summary={<>Recherche en cours</>}
              elapsedProgress={elapsedProgress}
              remainingSeconds={remainingSeconds}
            />
            <ConfirmButton variant="danger" onConfirm={() => cancelTechnology.mutate()} consequence="Vous récupérez 50 % du coût.">
              Annuler
            </ConfirmButton>
          </div>
        </div>
      ) : undefined}
      queue={queuedWithLevels.length > 0 ? (
        <SortableQueueList
          items={queuedWithLevels}
          getId={item => item.id}
          getLabel={item => `${TechnologyTranslations[item.technology_code].name} niveau ${item.level}`}
          groupOf={item => item.technology_code}
          blockedReason="Les niveaux d’une même technologie gardent leur ordre"
          onReorder={ids => reorderQueue.mutate(ids)}
          renderContent={item => (
            <>
              <span className="min-w-0 text-amber-dim">
                {TechnologyTranslations[item.technology_code].name}{' '}
                <span className="text-label">niveau {item.level}</span>
                <span className="text-label"> · {item.city_name}</span>
              </span>
              <QueueItemTiming
                start_at={item.start_at}
                finish_at={item.finish_at}
                duration_seconds={item.duration_seconds}
              />
            </>
          )}
          renderActions={item => (
            <Button
              variant="ghost"
              className="shrink-0 !px-2 !py-1"
              onClick={() => cancelQueued.mutate(item.id)}
            >
              Annuler
            </Button>
          )}
        />
      ) : undefined}
    />
  )
}
