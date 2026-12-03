import React, { useState } from 'react'
import classNames from 'classnames'
import type { Coordinates, RelicCopyView, RelicPowerView } from '@eoneom/api-client'

import { Button } from '#ui/button'
import { useActivateRelic } from '#relic/hooks'
import {
  RelicPowerKindLabels,
  RelicUnknownPowerLabels,
  formatRelicSeconds,
  formatRemaining,
} from '#relic/translations'
import { RelicCost } from '#relic/cost'

/** The power can be activated from the panel: an active, or a world power fired on activation. */
const isActivatable = (power: RelicPowerView): boolean => power.kind === 'active' || power.world?.trigger === 'on_activate'

/** Why « Activer » is unavailable now, `null` when it may be pressed. */
const activationBlock = (copy: RelicCopyView, power: RelicPowerView, now: number): string | null => {
  if (copy.state !== 'held') return copy.state === 'in_transit' ? 'En transfert' : 'En reconstitution'
  if (copy.dormant) return 'En sommeil'
  const until = copy.cooldowns[power.id]
  if (until && until > now) return `Recharge : ${formatRemaining(until, now)}`
  return null
}

const TargetPicker: React.FC<{ value: Coordinates, onChange: (next: Coordinates) => void }> = ({ value, onChange }) => (
  <div className="flex items-end gap-2">
    <label className="space-y-1">
      <span className="field-label">X</span>
      <span className="block w-20">
        <input
          className="field-input"
          type="number"
          min={1}
          value={value.x}
          onChange={event => onChange({ ...value, x: Number(event.target.value) })}
        />
      </span>
    </label>
    <label className="space-y-1">
      <span className="field-label">Y</span>
      <span className="block w-20">
        <input
          className="field-input"
          type="number"
          min={1}
          value={value.y}
          onChange={event => onChange({ ...value, y: Number(event.target.value) })}
        />
      </span>
    </label>
  </div>
)

/**
 * One power of a relic (slice 050 « Relic panel »): passive bonus and its cost, active with cost and cooldown, world
 * effect, or « ??? » with the hint from the stories. `copy` is set when the viewer holds it (« Activer »).
 */
export const RelicPowerRow: React.FC<{
  power: RelicPowerView
  copy?: RelicCopyView
  now: number
  defaultTarget?: Coordinates
}> = ({ power, copy, now, defaultTarget }) => {
  const activate = useActivateRelic()
  const [ target, setTarget ] = useState<Coordinates>(defaultTarget ?? { x: 1, y: 1 })
  const activatable = copy !== undefined && isActivatable(power)
  const block = copy && activatable ? activationBlock(copy, power, now) : null
  const greyed = copy?.dormant || copy?.state === 'in_transit'
  const running = copy?.active_effects.find(effect => effect.power_id === power.id && effect.ends_at > now)
  const cost = power.active?.cost ?? {}
  const hasCost = Object.values(cost).some(amount => (amount ?? 0) > 0)

  return (
    <li className={classNames('space-y-1 border-t border-rust/30 pt-2', greyed && 'opacity-80')}>
      <p className="m-0 flex flex-wrap items-baseline gap-2">
        <span className="w-16 shrink-0 text-meta uppercase tracking-wide text-label">{power.revealed ? RelicPowerKindLabels[power.kind] : '???'}</span>
        <span className="text-body text-ink">{power.revealed ? power.name : RelicUnknownPowerLabels[power.kind]}</span>
      </p>
      {power.revealed ? (
        <>
          {power.description && <p className="m-0 text-meta text-amber-dim">{power.description}</p>}
          {power.effects_text.length > 0 && (
            <p className="m-0 text-meta text-terminal">{power.effects_text.join(' · ')}</p>
          )}
          {power.drawbacks_text.length > 0 && (
            <p className="m-0 text-meta text-danger">Coût : {power.drawbacks_text.join(' · ')}</p>
          )}
        </>
      ) : (
        power.hint && <p className="m-0 text-meta italic text-label">{power.hint}</p>
      )}
      {power.active && (
        <p className="m-0 text-caption text-label">
          {power.active.duration_s ? `Durée : ${formatRelicSeconds(power.active.duration_s)} · ` : ''}
          Recharge : {formatRelicSeconds(power.active.cooldown_s)}
          {hasCost ? <> · <RelicCost cost={cost} cityId={copy?.city.id} /></> : null}
        </p>
      )}
      {power.revealed && power.world?.trigger === 'held_for' && power.world.held_for_s && (
        <p className="m-0 text-caption text-label">Se déclenche après {formatRelicSeconds(power.world.held_for_s)} de garde</p>
      )}
      {power.revealed && power.world?.trigger === 'on_activate' && power.world.cooldown_s && (
        <p className="m-0 text-caption text-label">Recharge : {formatRelicSeconds(power.world.cooldown_s)}</p>
      )}
      {running && <p className="m-0 text-meta text-amber">En cours : encore {formatRemaining(running.ends_at, now)}</p>}
      {copy && activatable && (
        <div className="flex flex-wrap items-end gap-2">
          {power.active?.target === 'cell' && <TargetPicker value={target} onChange={setTarget} />}
          <Button
            disabled={block !== null || activate.isPending}
            onClick={() => activate.mutate({
              copy_id: copy.id,
              power_id: power.id,
              ...(power.active?.target === 'cell' ? { target } : {}),
            })}
          >
            Activer{hasCost ? <> · <RelicCost cost={cost} cityId={copy.city.id} /></> : null}
          </Button>
          {block && <span className="text-meta text-label">{block}</span>}
        </div>
      )}
    </li>
  )
}
