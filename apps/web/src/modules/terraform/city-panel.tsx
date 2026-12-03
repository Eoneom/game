import React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { TerraformCityData, TerraformCityTrack } from '@eoneom/api-client'

import { useGetCity } from '#city/hooks'
import { useCountdownProgress } from '#hook/countdown-progress'
import {
  TerraformCityTierLabels,
  TerraformTrackLabels,
  canAfford,
  formatTerraformBonus,
  formatTerraformCoefficient,
  formatTerraformDuration,
} from '#terraform/format'
import { invalidateTerraform, useCancelCityTerraform, useCityTerraform, useStartCityTerraform } from '#terraform/hooks'
import { TerraformCostList, TerraformEffect, TerraformResourceLabel } from '#terraform/amounts'
import { Button } from '#ui/button'
import { ConfirmButton } from '#ui/confirm-button'
import { CountdownProgress } from '#ui/countdown-progress'

const RunningProject: React.FC<{ data: TerraformCityData }> = ({ data }) => {
  const queryClient = useQueryClient()
  const cancel = useCancelCityTerraform()
  const project = data.project
  const { remainingSeconds, elapsedProgress } = useCountdownProgress({
    startAt: project?.started_at,
    endAt: project?.finish_at,
    onDone: () => invalidateTerraform(queryClient),
  })
  if (!project) return null
  return (
    <div role="group" className="space-y-2" aria-label="Chantier en cours">
      <CountdownProgress
        summary={(
          <span className="text-body text-amber">
            {TerraformTrackLabels[project.track].name} · {TerraformCityTierLabels[project.tier]}
          </span>
        )}
        elapsedProgress={elapsedProgress}
        remainingSeconds={remainingSeconds}
      />
      <ConfirmButton
        disabled={cancel.isPending}
        consequence={`Vous récupérez ${Math.round(data.cancel_refund * 100)} % des ressources.`}
        onConfirm={() => cancel.mutate(data.city_id)}
      >
        Annuler (rembourse {Math.round(data.cancel_refund * 100)} %)
      </ConfirmButton>
    </div>
  )
}

const TrackCard: React.FC<{
  data: TerraformCityData
  track: TerraformCityTrack
  stock: { plastic: number, mushroom: number, plasma: number, water: number } | undefined
}> = ({ data, track, stock }) => {
  const start = useStartCityTerraform()
  const busy = data.project !== null
  const { name, flavour } = TerraformTrackLabels[track.track]

  return (
    <article className="space-y-2 rounded-sm border border-rust/40 bg-chrome/60 p-3" aria-label={name}>
      <header className="space-y-1">
        <h3 className="m-0 text-body font-semibold text-amber">{name}</h3>
        <p className="m-0 text-meta text-label">{flavour}</p>
        <p className="m-0 font-mono text-meta tabular-nums text-ink">
          <TerraformResourceLabel resource={track.resource}>: terrain {formatTerraformCoefficient(track.base)}</TerraformResourceLabel>
          {track.bonus > 0 ? <> · aménagé {formatTerraformBonus(track.bonus)}</> : null}
          {' '}→ {formatTerraformCoefficient(track.effective)}
          {track.cap_reached ? <span className="text-terminal"> · plafond atteint</span> : null}
        </p>
      </header>
      <ul className="m-0 list-none space-y-2 p-0">
        {track.tiers.map(tier => {
          const affordable = canAfford(stock, tier.cost)
          const reason = !tier.unlocked
            ? `Station niv. ${tier.station_level} requise`
            : track.cap_reached
              ? 'Plafond ×3,5 atteint'
              : busy
                ? 'Un chantier est déjà en cours'
                : !affordable
                  ? 'Ressources insuffisantes'
                  : null
          return (
            <li key={tier.tier} className="flex flex-wrap items-center justify-between gap-2 border-t border-edge/40 pt-2">
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="m-0 text-body text-ink">
                  {TerraformCityTierLabels[tier.tier]}{' '}
                  <span className="text-meta text-label">({formatTerraformBonus(tier.gain)} par chantier)</span>
                </p>
                <p className="m-0 font-mono text-meta tabular-nums text-amber-dim">
                  <TerraformEffect resource={track.resource} effective={track.effective} gain={tier.applied_gain} />
                </p>
                <p className="m-0 text-caption text-label">
                  <TerraformCostList cost={tier.cost} stock={stock} /> · {formatTerraformDuration(tier.duration_ms)}
                </p>
                {reason ? <p className="m-0 text-caption text-muted">{reason}</p> : null}
              </div>
              <Button
                disabled={reason !== null || start.isPending}
                onClick={() => start.mutate({ city_id: data.city_id, track: track.track, tier: tier.tier })}
              >
                Lancer
              </Button>
            </li>
          )
        })}
      </ul>
    </article>
  )
}

/**
 * The Station de terraformation's panel (slice 060 §2): the four tracks with the cell's base coefficient and bonus,
 * their three repeatable tiers (effect, cost, duration, station requirement) and the running project.
 */
export const TerraformStationPanel: React.FC<{ cityId: string }> = ({ cityId }) => {
  const { data, isPending, isError } = useCityTerraform(cityId)
  const { data: city } = useGetCity(cityId)
  if (isPending) return <p className="m-0 text-body text-label">Chargement…</p>
  if (isError || !data) return <p className="m-0 text-body text-danger">Impossible de charger la terraformation.</p>
  const stock = city ? { plastic: city.plastic, mushroom: city.mushroom, plasma: city.plasma, water: city.water ?? 0 } : undefined

  return (
    <section className="space-y-3" aria-label="Terraformation">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rust/50 pb-2">
        <h2 className="m-0 text-heading uppercase tracking-wide text-amber">Terraformation</h2>
        <p className="m-0 text-meta text-label">
          Station niv. <span className="text-amber">{data.station_level} / {data.station_max_level}</span>
          {' · '}Plafond <span className="text-amber">{formatTerraformCoefficient(data.cap)}</span>
        </p>
      </header>
      {data.station_level === 0 ? (
        <p className="m-0 text-meta text-amber-dim">Construisez la station pour lancer des chantiers.</p>
      ) : null}
      <RunningProject data={data} />
      {data.tracks.map(track => <TrackCard key={track.track} data={data} track={track} stock={stock} />)}
    </section>
  )
}
