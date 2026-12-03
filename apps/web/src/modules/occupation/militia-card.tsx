import React from 'react'
import type { MilitiaView } from '@eoneom/api-client'

import { DashboardCard } from '#location/dashboard/card'
import { useNow } from '#hook/now'
import { formatIn } from '#occupation/format'

interface Props {
  militia: MilitiaView | undefined
  /** `null` until the place's read arrives. */
  loading: boolean
}

/**
 * « Milice » (slice 070 §1): the place's civil defense, current / full, and when it is full again. It fights every
 * attack, never moves, costs nothing.
 */
export const MilitiaCard: React.FC<Props> = ({ militia, loading }) => {
  const now = useNow()
  return (
    <DashboardCard title="Milice" state={loading ? 'loading' : 'ready'}>
      {militia && (
        <div className="space-y-1">
          <p className="m-0 text-body">
            <span className="font-mono tabular-nums text-amber">{militia.current} / {militia.full}</span>
            <span className="text-amber-dim"> défenseurs civils</span>
          </p>
          <p className="m-0 text-meta text-label">
            {militia.full_at !== null && militia.current < militia.full
              ? `Complète ${formatIn(militia.full_at - now)}`
              : 'Complète. Elle grandit avec le développement de la ville et défend chaque attaque.'}
          </p>
        </div>
      )}
    </DashboardCard>
  )
}
