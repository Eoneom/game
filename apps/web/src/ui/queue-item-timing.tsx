import React from 'react'

import { useCountdownProgress } from '#hook/countdown-progress'
import { formatDuration } from '#helpers/duration'

interface Props {
  start_at: number
  finish_at: number
  duration_seconds: number
}

/** Remaining time until queue item completes, plus total job duration. */
export const QueueItemTiming: React.FC<Props> = ({
  start_at,
  finish_at,
  duration_seconds,
}) => {
  const { remainingSeconds } = useCountdownProgress({
    onDone: () => undefined,
    endAt: finish_at,
    startAt: start_at,
  })

  return (
    <span className="shrink-0 text-right font-mono text-caption leading-tight text-label">
      <span className="block text-amber-dim">fin {formatDuration(remainingSeconds, 'precise')}</span>
      <span className="block">{formatDuration(duration_seconds)}</span>
    </span>
  )
}
