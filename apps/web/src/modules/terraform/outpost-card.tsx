import React, { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  OUTPOST_TERRAFORM_TYPES,
  TERRAFORM_TIERS,
  type OutpostTerraformType,
  type TerraformOutpostData,
  type TerraformTier,
} from '@eoneom/api-client'

import { useCountdownProgress } from '#hook/countdown-progress'
import { DashboardCard, queryCardState } from '#location/dashboard/card'
import {
  OutpostTerraformTypeLabels,
  TerraformOutpostTierLabels,
  TerraformWorkStatusLabels,
  canAfford,
  formatTerraformBonus,
  formatTerraformCoefficient,
  formatTerraformDuration,
} from '#terraform/format'
import {
  invalidateTerraform,
  useCancelOutpostTerraform,
  useOrderOutpostTerraform,
  useOutpostTerraform,
  useResumeOutpostTerraform,
} from '#terraform/hooks'
import { TroopTranslations } from '#troop/translations'
import { TerraformCostList, TerraformEffect, TerraformResourceLabel } from '#terraform/amounts'
import { Button } from '#ui/button'
import { ConfirmButton } from '#ui/confirm-button'
import { CountdownProgress } from '#ui/countdown-progress'

const WorkBlock: React.FC<{ data: TerraformOutpostData }> = ({ data }) => {
  const queryClient = useQueryClient()
  const cancel = useCancelOutpostTerraform()
  const resume = useResumeOutpostTerraform()
  const work = data.work
  const running = work?.status === 'convoy' ? work.arrive_at : work?.status === 'working' ? work.finish_at : null
  const { remainingSeconds, elapsedProgress } = useCountdownProgress({
    // From the whole work duration: after a resume, started_at is the resume time and the bar would restart at 0.
    startAt: work?.status === 'working'
      ? (work.finish_at != null ? work.finish_at - work.duration_ms : work.started_at ?? undefined)
      : undefined,
    endAt: running ?? undefined,
    onDone: () => invalidateTerraform(queryClient),
  })
  if (!work) return null
  const label = `${OutpostTerraformTypeLabels[work.type]} · ${TerraformOutpostTierLabels[work.tier]}`

  return (
    <div role="group" className="space-y-2" aria-label="Aménagement en cours">
      <p className="m-0 text-meta text-label">{TerraformWorkStatusLabels[work.status]}</p>
      {work.status === 'paused' ? (
        <>
          <p className="m-0 text-body text-amber">{label}</p>
          <p className="m-0 text-meta text-amber-dim">
            Suspendu après une bataille : reste {formatTerraformDuration(work.remaining_ms ?? 0)} de travaux.
          </p>
        </>
      ) : (
        <CountdownProgress
          summary={<span className="text-body text-amber">{label}</span>}
          elapsedProgress={work.status === 'working' ? elapsedProgress : 0}
          remainingSeconds={remainingSeconds}
          doneLabel={work.status === 'convoy' ? 'Arrivé' : 'Terminé'}
        />
      )}
      <div className="flex flex-wrap gap-2">
        {work.status === 'paused' ? (
          <Button disabled={resume.isPending} onClick={() => resume.mutate(data.outpost_id)}>Reprendre</Button>
        ) : null}
        {work.status !== 'convoy' ? (
          <ConfirmButton
            disabled={cancel.isPending}
            consequence="Les matériaux envoyés sont perdus."
            onConfirm={() => cancel.mutate(data.outpost_id)}
          >
            Annuler (matériaux perdus)
          </ConfirmButton>
        ) : null}
      </div>
    </div>
  )
}

const OrderForm: React.FC<{ data: TerraformOutpostData }> = ({ data }) => {
  const order = useOrderOutpostTerraform()
  const [ type, setType ] = useState<OutpostTerraformType>('mycelium_beds')
  const [ tier, setTier ] = useState<TerraformTier>('small')
  const [ cityId, setCityId ] = useState<string>(data.sources[0]?.city_id ?? '')
  const [ engineer, setEngineer ] = useState(false)

  const improvement = data.types.find(candidate => candidate.type === type)
  const source = data.sources.find(candidate => candidate.city_id === cityId)
  const tierItem = improvement?.tiers.find(candidate => candidate.tier === tier)
  if (!improvement || !tierItem) return null
  const loading = source?.tiers[tier]
  const carrierCount = loading?.carriers?.reduce((sum, carrier) => sum + carrier.count, 0) ?? 0
  const withEngineer = engineer && (source?.engineers ?? 0) > 0

  const reason = !source
    ? 'Aucune ville pour envoyer le convoi'
    : source.station_level < tierItem.station_level
      ? `Station niv. ${tierItem.station_level} requise dans ${source.name}`
      : improvement.cap_reached
        ? 'Plafond ×3,5 atteint'
        : data.work
          ? 'Un aménagement est déjà en cours'
          : !canAfford(source.stock, tierItem.cost)
            ? `Ressources insuffisantes dans ${source.name}`
            : !loading?.carriers
              ? `Transporteurs insuffisants dans ${source.name}`
              : null

  return (
    <form
      className="space-y-2 border-t border-edge/40 pt-2"
      aria-label="Envoyer un convoi d’aménagement"
      onSubmit={event => {
        event.preventDefault()
        if (reason || !source) return
        order.mutate({ outpost_id: data.outpost_id, type, tier, city_id: source.city_id, engineer: withEngineer })
      }}
    >
      <div className="flex flex-wrap gap-2">
        <label className="space-y-1">
          <span className="block text-caption uppercase tracking-wider text-label">Aménagement</span>
          <span className="inline-block w-44">
            <select className="field-input" value={type} onChange={event => setType(event.target.value as OutpostTerraformType)}>
              {OUTPOST_TERRAFORM_TYPES.map(candidate => (
                <option key={candidate} value={candidate}>{OutpostTerraformTypeLabels[candidate]}</option>
              ))}
            </select>
          </span>
        </label>
        <label className="space-y-1">
          <span className="block text-caption uppercase tracking-wider text-label">Taille</span>
          <span className="inline-block w-44">
            <select className="field-input" value={tier} onChange={event => setTier(event.target.value as TerraformTier)}>
              {TERRAFORM_TIERS.map(candidate => (
                <option key={candidate} value={candidate}>{TerraformOutpostTierLabels[candidate]}</option>
              ))}
            </select>
          </span>
        </label>
        <label className="space-y-1">
          <span className="block text-caption uppercase tracking-wider text-label">Ville d’origine</span>
          <span className="inline-block w-44">
            <select className="field-input" value={cityId} onChange={event => setCityId(event.target.value)}>
              {data.sources.map(candidate => (
                <option key={candidate.city_id} value={candidate.city_id}>
                  {candidate.name} (station {candidate.station_level})
                </option>
              ))}
            </select>
          </span>
        </label>
      </div>
      <p className="m-0 font-mono text-meta tabular-nums text-amber-dim">
        <TerraformEffect resource={improvement.resource} effective={improvement.effective} gain={tierItem.applied_gain} />
      </p>
      <p className="m-0 text-caption text-label"><TerraformCostList cost={tierItem.cost} stock={source?.stock} /></p>
      {source ? (
        <p className="m-0 text-caption text-label">
          {loading?.carriers
            ? <>{carrierCount} transporteur{carrierCount > 1 ? 's' : ''} ({loading.carriers.map(carrier => `${carrier.count} ${TroopTranslations[carrier.code].name}`).join(', ')})</>
            : 'Transporteurs insuffisants'}
          {loading?.travel_ms ? <> · trajet ≈ {formatTerraformDuration(loading.travel_ms)}</> : null}
          {' · '}travaux {formatTerraformDuration(withEngineer ? source.engineer_duration_ms : source.duration_ms)}
        </p>
      ) : null}
      {source && source.engineers > 0 ? (
        <label className="flex items-center gap-2 text-meta text-label">
          <input type="checkbox" checked={engineer} onChange={event => setEngineer(event.target.checked)} />
          Envoyer un ingénieur de chantier (travaux deux fois plus rapides)
        </label>
      ) : null}
      {reason ? <p className="m-0 text-caption text-muted">{reason}</p> : null}
      <Button type="submit" disabled={reason !== null || order.isPending}>Envoyer le convoi</Button>
    </form>
  )
}

/**
 * « Aménagements » of a permanent outpost (slice 060 §3): plastic and mushroom of the cell (terrain, bonus, effective),
 * the running order (convoy, work, pause) and the convoy form (type, tier, source city, engineer).
 */
export const OutpostTerraformCard: React.FC<{ outpostId: string }> = ({ outpostId }) => {
  const query = useOutpostTerraform(outpostId)
  const data = query.data?.outpost_id === outpostId ? query.data : undefined

  return (
    <DashboardCard
      title="Aménagements"
      className="col-span-2"
      state={queryCardState({ data, isError: query.isError })}
      onRetry={() => void query.refetch()}
    >
      {data ? (
        <div className="space-y-3">
          <ul className="m-0 list-none space-y-1 p-0">
            {data.types.map(type => (
              <li key={type.type} className="font-mono text-meta tabular-nums text-ink">
                <TerraformResourceLabel resource={type.resource}>: terrain {formatTerraformCoefficient(type.base)}</TerraformResourceLabel>
                {type.bonus > 0 ? <> · aménagé {formatTerraformBonus(type.bonus)}</> : null}
                {' '}→ {formatTerraformCoefficient(type.effective)}
                {type.cap_reached ? <span className="text-terminal"> · plafond atteint</span> : null}
              </li>
            ))}
          </ul>
          {data.permanent ? (
            <>
              <WorkBlock data={data} />
              <OrderForm data={data} />
            </>
          ) : (
            <p className="m-0 text-meta text-amber-dim">Rendez l’avant-poste permanent pour l’aménager.</p>
          )}
        </div>
      ) : null}
    </DashboardCard>
  )
}
