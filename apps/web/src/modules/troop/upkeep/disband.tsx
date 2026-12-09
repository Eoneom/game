import React, { useState } from 'react'
import type { TroopCode, TroopDisbandRequest } from '@eoneom/api-client'

import { ConfirmButton } from '#ui/confirm-button'
import { useDisbandTroops } from '#troop/upkeep/hooks'

interface Props {
  location: TroopDisbandRequest['location']
  code: TroopCode
  /** Units neither reserved by an Order nor assigned to a route. */
  free: number
  /** Effective upkeep of one unit here, per game hour. */
  upkeepPerUnit?: number
}

/** « Démobiliser » (slice 077 §3.4): free units of the garrison are lost, with no refund. */
export const TroopDisband: React.FC<Props> = ({ location, code, free, upkeepPerUnit }) => {
  const [ count, setCount ] = useState(1)
  const disband = useDisbandTroops(location)
  if (free <= 0) return null
  const value = Math.min(Math.max(1, count), free)

  return (
    <section className="space-y-2" aria-label="Démobiliser">
      <h3 className="m-0 text-caption uppercase tracking-wider text-label">Démobiliser</h3>
      {upkeepPerUnit !== undefined && upkeepPerUnit > 0 ? (
        <p className="m-0 text-meta text-amber-dim">
          Économie d&apos;entretien : {Math.round(upkeepPerUnit * value * 10) / 10}/h
        </p>
      ) : null}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-[7rem] flex-col gap-1">
          <span className="field-label">Unités à démobiliser</span>
          <input
            type="number"
            className="field-input field-input--number w-28"
            value={value}
            min={1}
            max={free}
            onChange={event => {
              const next = Number.parseInt(event.target.value, 10)
              setCount(Number.isNaN(next) || next <= 0 ? 1 : next)
            }}
          />
        </label>
        <ConfirmButton
          variant="danger"
          disabled={disband.isPending}
          consequence="Ces unités seront perdues sans remboursement."
          onConfirm={() => {
            disband.mutate({ code, count: value })
            setCount(1)
          }}
        >
          Démobiliser
        </ConfirmButton>
      </div>
    </section>
  )
}
