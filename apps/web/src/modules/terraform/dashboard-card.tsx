import React from 'react'
import { BuildingCode } from '@eoneom/api-client'

import { DashboardQueueCard } from '#city/dashboard/queue-card'
import { queryCardState } from '#location/dashboard/card'
import { useCountdownRefetch } from '#location/dashboard/refetch'
import { TerraformCityTierLabels, TerraformTrackLabels } from '#terraform/format'
import { terraformKeys, useCityTerraform } from '#terraform/hooks'

/** « Terraformation » (slice 060): the city's running project; shown once the city has a station or a project. */
export const TerraformDashboardCard: React.FC<{ cityId: string }> = ({ cityId }) => {
  const query = useCityTerraform(cityId)
  const refetch = useCountdownRefetch(terraformKeys.city(cityId))
  const data = query.data?.city_id === cityId ? query.data : undefined
  if (!data || (data.station_level === 0 && !data.project)) return null
  const project = data.project

  return (
    <DashboardQueueCard
      title="Terraformation"
      to="/city/$cityId/base/building"
      params={{ cityId }}
      state={queryCardState({ data, isError: query.isError })}
      onRetry={() => void query.refetch()}
      onJobDone={refetch}
      active={project ? {
        label: <>{TerraformTrackLabels[project.track].name} · {TerraformCityTierLabels[project.tier]}</>,
        startAt: project.started_at,
        endAt: project.finish_at,
      } : null}
      waiting={[]}
      limit={1}
      footer={<>Station niveau <span className="font-mono text-amber">{data.station_level}</span></>}
      empty={{
        sentence: 'Aucun chantier de terraformation.',
        cta: { label: 'Choisir un chantier', to: '/city/$cityId/base/building', params: { cityId }, search: { code: BuildingCode.TERRAFORMING_STATION } },
      }}
    />
  )
}
