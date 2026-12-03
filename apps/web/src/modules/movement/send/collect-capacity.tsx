import React from 'react'

import { formatInteger } from '#helpers/number'

const CAPACITY_TOO_LOW = 'Capacité insuffisante pour tout ramasser'

/** « Capacité 12 000 / épaves connues 8 400 » of a « Récupérer » order (slice 048); a low capacity only warns. */
export const MovementSendCollectCapacity: React.FC<{ capacity: number; knownTotal: number | null }> = ({ capacity, knownTotal }) => {
  const ratio = knownTotal && knownTotal > 0 ? Math.min(1, capacity / knownTotal) : 1
  return (
    <section className="space-y-1" aria-label="Capacité de récupération">
      <p className="m-0 text-body text-amber-dim">
        Capacité <span className="font-mono tabular-nums text-amber">{formatInteger(capacity)}</span>
        {knownTotal !== null && (
          <> / épaves connues <span className="font-mono tabular-nums text-amber">{formatInteger(knownTotal)}</span></>
        )}
      </p>
      {knownTotal !== null && (
        <div className="h-2 w-full rounded-sm bg-chrome-3" aria-hidden>
          <div className="h-2 rounded-sm bg-copper" style={{ width: `${Math.round(ratio * 100)}%` }} />
        </div>
      )}
      {knownTotal !== null && capacity < knownTotal && (
        <p className="m-0 text-meta text-amber" role="status">{CAPACITY_TOO_LOW}</p>
      )}
    </section>
  )
}
