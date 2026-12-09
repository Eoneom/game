import React from 'react'

import { formatExactHourly, formatHourlyEarnings } from '#helpers/number'
import { GameTime } from '#ui/game-time'
import { formatUpkeepRate, formatUpkeepShare } from '#troop/upkeep/format'
import { useUpkeep } from '#troop/upkeep/hooks'

interface Props {
  /** The city's share (`GET /city/:id` `upkeep`), per real second. */
  upkeep?: { mushroom_per_second: number, charged: boolean }
  /** The city's gross mushroom production per real second. */
  mushroomPerSecond: number
  /** The army-wide footer line (resource panel). */
  footer?: boolean
}

/**
 * Slice 077 §9: the « Entretien des troupes » line under the mushroom production, with the net once charged, or the
 * date it starts during the grace period; the resource panel adds the army total and its share.
 */
export const UpkeepProductionLines: React.FC<Props> = ({ upkeep, mushroomPerSecond, footer = false }) => {
  const { data: view } = useUpkeep()
  if (!upkeep || upkeep.mushroom_per_second <= 0) return null
  const share = `−${formatHourlyEarnings(upkeep.mushroom_per_second).replace('~', '')}`

  return (
    <div className="space-y-1" data-upkeep-lines>
      {upkeep.charged ? (
        <p className="m-0 text-meta text-danger">
          Entretien des troupes <span title={formatExactHourly(upkeep.mushroom_per_second)}>{share}</span> (part de cette ville) · net champignon{' '}
          <span className="font-mono">{formatHourlyEarnings(mushroomPerSecond - upkeep.mushroom_per_second)}</span>
        </p>
      ) : (
        <p className="m-0 text-meta text-amber-dim">
          Entretien des troupes <span title={formatExactHourly(upkeep.mushroom_per_second)}>{share}</span>
          {view ? <>, prélevé à partir de <GameTime at={view.charge_from} /></> : null}
        </p>
      )}
      {footer && view ? (
        <p className="m-0 text-meta text-amber-dim">
          Entretien de l&apos;armée : {formatUpkeepRate(view.rate_per_hour)} au total · {formatUpkeepShare(view.share)}
        </p>
      ) : null}
    </div>
  )
}
