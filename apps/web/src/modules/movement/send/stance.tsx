import React from 'react'
import classNames from 'classnames'
import type { Stance } from '@eoneom/api-client'

import { SITE_WAIT_HELP, STANCE_LABELS, STANCE_ORDER } from '#expedition/translations'

/** « Consigne si vous ne répondez pas » (slice 049): the choice applied when the site event times out. */
export const MovementSendStance: React.FC<{ stance: Stance; onChange: (stance: Stance) => void }> = ({ stance, onChange }) => (
  <fieldset className="m-0 border-0 p-0">
    <legend className="mb-2 px-0 field-label">Consigne si vous ne répondez pas</legend>
    <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Consigne si vous ne répondez pas">
      {STANCE_ORDER.map(value => (
        <label
          key={value}
          className={classNames(
            'cursor-pointer rounded-sm border px-3 py-1 text-meta transition',
            value === stance ? 'border-amber bg-chrome text-amber' : 'border-rust/50 text-amber-dim hover:border-rust hover:text-amber'
          )}
        >
          <input type="radio" name="movement_send_stance" value={value} checked={value === stance} onChange={() => onChange(value)} className="sr-only" />
          {STANCE_LABELS[value]}
        </label>
      ))}
    </div>
    <p className="m-0 mt-1 text-caption text-label">{SITE_WAIT_HELP}</p>
  </fieldset>
)
