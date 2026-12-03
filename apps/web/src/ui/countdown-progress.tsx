import React, { useId } from 'react'

import { formatDuration } from '#helpers/duration'

export interface CountdownProgressProps {
  summary: React.ReactNode
  elapsedProgress: number
  remainingSeconds: number
  doneLabel?: string
}

export const CountdownProgress: React.FC<CountdownProgressProps> = ({
  summary,
  elapsedProgress,
  remainingSeconds,
  doneLabel = 'Terminé'
}) => {
  const summaryId = useId()
  const timeLabel = formatDuration(remainingSeconds, 'precise')
  const complete = remainingSeconds <= 0
  const fillPct = Math.min(100, Math.max(0, elapsedProgress * 100))

  return (
    <div className="countdown-progress space-y-1 rounded-sm border border-rust/40 bg-chrome/60 p-2">
      <p id={summaryId} className="countdown-progress__summary m-0 text-meta text-amber-dim">{summary}</p>
      {complete ? (
        <p className="countdown-progress__time m-0 text-body text-terminal" aria-live="polite">
          {doneLabel}
        </p>
      ) : (
        <>
          <div
            role="progressbar"
            aria-labelledby={summaryId}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(elapsedProgress * 100)}
            aria-valuetext={`${Math.round(elapsedProgress * 100)} pour cent écoulé, ${timeLabel} restant`}
          >
            <div className="countdown-progress__track h-2 overflow-hidden rounded-sm border border-rust/50 bg-chrome">
              <div
                // No CSS transition: the width is already updated every frame, and a transition would lag behind it
                // and visibly slide back to 0 when the next job of the queue takes over.
                className="countdown-progress__fill h-full bg-gradient-to-r from-copper to-amber"
                style={{ width: `${fillPct}%` }}
              />
            </div>
          </div>
          <p className="countdown-progress__time m-0 font-mono text-body text-amber" aria-live="polite">
            {timeLabel}
          </p>
        </>
      )}
    </div>
  )
}
