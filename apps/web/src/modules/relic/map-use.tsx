import React, { useEffect, useRef } from 'react'
import type { Coordinates, RelicDataResponse } from '@eoneom/api-client'

import { formatCoordinates } from '#helpers/coordinates'
import { Button } from '#ui/button'
import { useDialogFocus } from '#ui/dialog-focus'
import { useActivateRelic } from '#relic/hooks'
import { formatResources } from '#ui/resource/format'
import type { MapRelicPower } from '#map/cell-menu'

/** Cell-target powers ready now (awake held copies, off cooldown): « Utiliser une relique ici » (slice 050). */
export const readyCellPowers = (data: RelicDataResponse | undefined, now: number): MapRelicPower[] => (data?.copies ?? [])
  .filter(copy => copy.state === 'held' && !copy.dormant)
  .flatMap(copy => copy.powers
    .filter(power => power.active?.target === 'cell' && (copy.cooldowns[power.id] ?? 0) <= now)
    .map(power => ({
      copy_id: copy.id,
      power_id: power.id,
      name: power.revealed && power.name ? power.name : '???',
      relic_name: copy.relic_name,
      cost: formatResources(power.active?.cost ?? {}),
    })))

/** Confirmation popover of a relic power used on a map cell. */
export const RelicUseConfirm: React.FC<{
  power: MapRelicPower
  coordinates: Coordinates
  onClose: () => void
}> = ({ power, coordinates, onClose }) => {
  const activate = useActivateRelic()
  const ref = useRef<HTMLDivElement>(null)
  // Escape cancels; focus starts on « Activer » and goes back to the map on close (the cell menu that opened it is gone).
  const onKeyDown = useDialogFocus(ref, { onEscape: onClose, returnFocusTo: () => document.querySelector<HTMLElement>('.map-stage') })
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus()
  }, [])
  return (
    <div ref={ref} onKeyDown={onKeyDown} role="dialog" aria-label="Utiliser une relique" className="absolute bottom-4 left-1/2 z-30 w-80 -translate-x-1/2 space-y-2 surface-panel border-edge p-3 shadow-lg">
      <p className="m-0 text-body text-ink">
        {power.relic_name} — <span className="text-amber">{power.name}</span> sur la case {formatCoordinates(coordinates)} ?
      </p>
      {power.cost && <p className="m-0 text-meta text-label">Coût : {power.cost}</p>}
      <div className="flex gap-2">
        <Button
          disabled={activate.isPending}
          onClick={() => activate.mutate({ copy_id: power.copy_id, power_id: power.power_id, target: coordinates }, { onSuccess: onClose })}
        >
          Activer
        </Button>
        <Button variant="ghost" onClick={onClose}>Annuler</Button>
      </div>
    </div>
  )
}
