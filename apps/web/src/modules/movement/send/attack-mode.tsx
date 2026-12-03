import React from 'react'
import classNames from 'classnames'
import type { AttackMode, TroopMovementEstimateDataResponse } from '@eoneom/api-client'

type AttackTarget = NonNullable<TroopMovementEstimateDataResponse['attack_target']>

export const ATTACK_MODE_LABELS: Record<AttackMode, string> = {
  raid: 'Piller',
  occupy: 'Occuper',
}

const ATTACK_MODE_HINTS: Record<AttackMode, string> = {
  raid: 'Butin et épaves, puis toutes les troupes survivantes rentrent.',
  occupy: 'Les survivants restent en garnison : tribut, résistance et risque de révolte.',
}

/** Why « Occuper » is unavailable (slice 070 §7). */
export const OCCUPATION_REFUSAL_LABEL = 'En répit après une occupation : seul le pillage est possible pendant 24 h.'

const LIBERATION_HINT = 'Lieu occupé de votre camp : votre armée se joint aux insurgés contre la garnison.'

interface Props {
  target: AttackTarget
  mode: AttackMode
  onChange: (mode: AttackMode) => void
}

/**
 * « Piller » / « Occuper » for an attack on a city or a permanent outpost (slice 070 §2.1), or the « Libérer » line when
 * the target is an occupied place of the sender's camp (no mode then).
 */
export const MovementSendAttackMode: React.FC<Props> = ({ target, mode, onChange }) => {
  if (target.liberation) {
    return (
      <section className="space-y-1" aria-label="Libérer">
        <h3 className="m-0 field-label">Ordre : Libérer</h3>
        <p className="m-0 text-body text-amber-dim">{LIBERATION_HINT}</p>
      </section>
    )
  }
  if (!target.settlement) {
    return null
  }
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="mb-2 px-0 field-label">Mode d'attaque</legend>
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Mode d'attaque">
        {([ 'raid', 'occupy' ] as const).map(value => {
          const disabled = value === 'occupy' && !target.occupation_allowed
          const selected = mode === value
          const reason = disabled && target.occupation_refusal === 'immune' ? OCCUPATION_REFUSAL_LABEL : null
          return (
            <label
              key={value}
              className={classNames(
                'flex flex-col gap-1 rounded-sm border px-3 py-2 transition',
                disabled ? 'cursor-not-allowed' : 'cursor-pointer',
                selected
                  ? 'border-amber bg-chrome text-amber'
                  : 'border-rust/50 text-amber-dim hover:border-rust hover:text-amber'
              )}
            >
              <span className={classNames('flex items-center gap-2 text-body', disabled && 'text-label')}>
                <input
                  type="radio"
                  name="movement_send_attack_mode"
                  value={value}
                  checked={selected}
                  disabled={disabled}
                  onChange={() => onChange(value)}
                />
                {ATTACK_MODE_LABELS[value]}
              </span>
              <span className={classNames('text-caption', reason ? 'text-danger' : 'text-label')}>
                {reason ?? ATTACK_MODE_HINTS[value]}
              </span>
            </label>
          )
        })}
      </div>
      {target.occupied && (
        <p className="m-0 mt-2 text-caption text-label">Ce lieu est occupé : l'attaque affronte sa garnison.</p>
      )}
    </fieldset>
  )
}
