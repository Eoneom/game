import React from 'react'
import { BuildingCode } from '@eoneom/api-client'

import { useListBuildings } from '#building/hooks'
import { DashboardCard, queryCardState } from '#location/dashboard/card'
import { useRelics } from '#relic/hooks'
import { rebuildableEntries } from '#relic/rebuild'

/** « Reliques » (slice 050): shown when the city holds or rebuilds a relic, or has a Reliquaire. */
export const RelicDashboardCard: React.FC<{ cityId: string }> = ({ cityId }) => {
  const relicsQuery = useRelics()
  const buildingsQuery = useListBuildings(cityId)
  const level = buildingsQuery.data?.buildings.find(building => building.code === BuildingCode.RELIQUARY)?.level ?? 0
  const copies = (relicsQuery.data?.copies ?? []).filter(copy => copy.city.id === cityId)
  if (level === 0 && copies.length === 0) return null
  const rebuildable = relicsQuery.data ? rebuildableEntries(relicsQuery.data).length : 0
  return (
    <DashboardCard
      title="Reliques"
      to="/city/$cityId/base/building"
      params={{ cityId }}
      search={{ code: BuildingCode.RELIQUARY }}
      state={queryCardState(relicsQuery, buildingsQuery)}
      onRetry={() => {
        if (relicsQuery.isError) void relicsQuery.refetch()
        if (buildingsQuery.isError) void buildingsQuery.refetch()
      }}
    >
      <div className="space-y-2">
        <p className="m-0 text-meta text-label">Reliquaire niveau <span className="font-mono text-amber">{level}</span></p>
        {copies.length === 0 ? (
          <p className="m-0 text-meta text-amber-dim">Aucune relique dans cette ville.</p>
        ) : (
          <ul className="m-0 list-none space-y-1 p-0">
            {copies.map(copy => (
              <li key={copy.id} className="text-meta">
                <span className="text-amber">{copy.relic_name}</span>
                {copy.state === 'reserved' && <span className="text-label"> · en reconstitution</span>}
                {copy.state === 'in_transit' && <span className="text-label"> · en transfert</span>}
                {copy.dormant && <span className="text-label"> · en sommeil</span>}
              </li>
            ))}
          </ul>
        )}
        {rebuildable > 0 && <p className="m-0 text-meta text-amber-dim">{rebuildable} schéma{rebuildable > 1 ? 's' : ''} complet{rebuildable > 1 ? 's' : ''} à reconstituer</p>}
      </div>
    </DashboardCard>
  )
}
