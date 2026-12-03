import React, { useId, useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  CombatRole,
  MovementAction,
  OCCUPATION_POLICIES,
  OutpostType,
  type Coordinates,
  type OccupationView,
} from '@eoneom/api-client'
import { troop_characteristics } from '@server-core/troop/constant/characteristic'

import { Button } from '#ui/button'
import { ConfirmButton } from '#ui/confirm-button'
import { CoordinatesLink } from '#ui/coordinates-link'
import { ResourceList } from '#ui/resource/resource-list'
import { PlayerLink } from '#player/link'
import { TroopTranslations } from '#troop/translations'
import { useListCities } from '#city/hooks'
import { useListOutposts } from '#outpost/hooks'
import { movementSendPath, useActingOrigin } from '#movement/navigation'
import { ResistanceGauge } from '#occupation/gauge'
import { OCCUPATION_POLICY_HINTS, OCCUPATION_POLICY_LABELS, formatCoverage, outpostLabel, placeLabel } from '#occupation/format'
import { useHaulTribute, useSetOccupationPolicy, useSetOccupationStrategy, useWithdrawOccupation } from '#occupation/hooks'
import { MovementCreateCombatStrategy } from '#movement/send/strategy'
import { formatInteger } from '#helpers/number'

const AnyLink = Link as unknown as React.ComponentType<{
  to: string
  search?: Record<string, string | number>
  className?: string
  children: React.ReactNode
}>

const linkClass = 'inline-block rounded-sm border border-rust/60 px-3 py-1.5 text-meta font-semibold uppercase tracking-wide text-amber hover:border-amber'

const coordinatesKey = (coordinates: Coordinates): string => [ coordinates.x, coordinates.y ].join(':')

/** The occupier's own carriers in the garrison: the only units « Rapatrier le tribut » may send (§4.2). */
export const garrisonCarriers = (occupation: Pick<OccupationView, 'garrison' | 'occupier'>) =>
  occupation.garrison.filter(row =>
    row.player_id === occupation.occupier.id
    && row.count > 0
    && troop_characteristics[row.code].combat_role === CombatRole.CARRIER
  )

interface Props {
  occupation: OccupationView
}

/**
 * One occupation as its occupier sees it (slice 070 §11): resistance and trend, coverage, sabotage forecast, tribute
 * against its cap, the policy selector, and « Renforcer », « Rapatrier le tribut », « Lever l'occupation ».
 */
export const OccupationCard: React.FC<Props> = ({ occupation }) => {
  const occupier = occupation.role === 'occupier'
  const policyName = useId()
  const destinationId = useId()
  const setPolicy = useSetOccupationPolicy()
  const setStrategy = useSetOccupationStrategy()
  const haul = useHaulTribute()
  const withdraw = useWithdrawOccupation()
  const origin = useActingOrigin()
  const { data: citiesData } = useListCities()
  const { data: outpostsData } = useListOutposts()
  const homes = [
    ...(citiesData?.cities ?? []).map(city => ({ label: city.name, coordinates: city.coordinates })),
    ...(outpostsData?.outposts ?? [])
      .filter(outpost => outpost.type === OutpostType.PERMANENT)
      .map(outpost => ({ label: outpostLabel(outpost.coordinates), coordinates: outpost.coordinates })),
  ]
  const [ destination, setDestination ] = useState<string>('')
  const chosen = homes.find(home => coordinatesKey(home.coordinates) === destination) ?? homes[0]
  const carriers = garrisonCarriers(occupation)
  const tributeEmpty = Object.values(occupation.tribute).every(amount => amount <= 0)
  const name = placeLabel(occupation)

  return (
    <article aria-label={`Occupation de ${name}`} className="space-y-3 rounded-sm border border-rust/50 bg-chrome/60 p-3">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="m-0 text-heading text-amber">
          {occupation.location.name ?? (occupation.location.kind === 'city' ? 'Ville' : 'Avant-poste')}{' '}
          <CoordinatesLink coordinates={occupation.coordinates} />
        </h2>
        <span className="text-meta text-amber-dim">
          {occupier ? 'Propriétaire : ' : 'Occupant : '}
          {occupier
            ? <PlayerLink id={occupation.owner.id} name={occupation.owner.name} faction_code={occupation.owner.faction_code} />
            : <PlayerLink id={occupation.occupier.id} name={occupation.occupier.name} faction_code={occupation.occupier.faction_code} />}
        </span>
      </header>

      <ResistanceGauge resistance={occupation.resistance} growth_per_hour={occupation.growth_per_hour} />

      <dl className="m-0 grid gap-1 text-meta sm:grid-cols-2">
        <div className="flex justify-between gap-2">
          <dt className="text-amber-dim">Couverture</dt>
          <dd className={occupation.coverage < 1 ? 'm-0 font-mono tabular-nums text-danger' : 'm-0 font-mono tabular-nums text-amber'}>
            {formatCoverage(occupation.coverage)}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-amber-dim">Puissance de la garnison</dt>
          <dd className="m-0 font-mono tabular-nums text-amber">{formatInteger(Math.round(occupation.garrison_power))} / {formatInteger(Math.round(occupation.required_power))}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-amber-dim">Sabotage prévu</dt>
          <dd className="m-0 font-mono tabular-nums text-amber">
            {occupation.sabotage_per_hour.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} unité(s)/h
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-amber-dim">Garnison</dt>
          <dd className="m-0 text-right text-amber">
            {occupation.garrison.length > 0
              ? occupation.garrison.map(row => `${row.count} ${TroopTranslations[row.code].name}`).join(', ')
              : 'aucune'}
          </dd>
        </div>
      </dl>

      <div className="space-y-1 text-meta">
        <p className="m-0 text-amber-dim">Tribut</p>
        <p className="m-0"><ResourceList amounts={occupation.tribute} zeros /></p>
        <p className="m-0 text-caption text-label">Plafond (24 h) : <ResourceList amounts={occupation.tribute_cap} zeros /></p>
      </div>

      {occupier && (
        <>
          <fieldset className="m-0 border-0 p-0" disabled={setPolicy.isPending}>
            <legend className="mb-2 px-0 field-label">Politique de tribut</legend>
            <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Politique de tribut">
              {OCCUPATION_POLICIES.map(policy => (
                <label
                  key={policy}
                  htmlFor={`${policyName}-${policy}`}
                  className={occupation.policy === policy
                    ? 'flex cursor-pointer flex-col rounded-sm border border-amber bg-chrome px-3 py-2 text-body text-amber'
                    : 'flex cursor-pointer flex-col rounded-sm border border-rust/50 bg-chrome/40 px-3 py-2 text-body text-amber-dim hover:border-rust hover:text-amber'}
                >
                  <span>
                    <input
                      id={`${policyName}-${policy}`}
                      type="radio"
                      name={policyName}
                      value={policy}
                      checked={occupation.policy === policy}
                      className="mr-2"
                      onChange={() => setPolicy.mutate({ occupation_id: occupation.id, policy })}
                    />
                    {OCCUPATION_POLICY_LABELS[policy]}
                  </span>
                  <span className="text-caption text-label">{OCCUPATION_POLICY_HINTS[policy]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {/* One radio group per card: several occupations are listed on one page. */}
          <MovementCreateCombatStrategy
            name={`${policyName}-strategy`}
            legend="Stratégie de la garnison"
            strategy={occupation.combat_strategy}
            disabled={setStrategy.isPending}
            onChange={combat_strategy => {
              if (combat_strategy !== occupation.combat_strategy) setStrategy.mutate({ occupation_id: occupation.id, combat_strategy })
            }}
          />

          <div className="flex flex-wrap items-end gap-2">
            {origin && (
              <AnyLink
                to={movementSendPath(origin)}
                search={{ x: occupation.coordinates.x, y: occupation.coordinates.y, action: MovementAction.REINFORCE }}
                className={linkClass}
              >
                Renforcer
              </AnyLink>
            )}
            <div className="flex flex-wrap items-end gap-2">
              <span className="flex flex-col gap-1">
                <label htmlFor={destinationId} className="field-label">Destination du tribut</label>
                <select
                  id={destinationId}
                  className="field-input"
                  value={chosen ? coordinatesKey(chosen.coordinates) : ''}
                  onChange={event => setDestination(event.target.value)}
                >
                  {homes.map(home => (
                    <option key={coordinatesKey(home.coordinates)} value={coordinatesKey(home.coordinates)}>{home.label}</option>
                  ))}
                </select>
              </span>
              <Button
                variant="ghost"
                disabled={!chosen || carriers.length === 0 || tributeEmpty || haul.isPending}
                onClick={() => chosen && haul.mutate({
                  occupation_id: occupation.id,
                  troops: carriers.map(({ code, count }) => ({ code, count })),
                  destination: chosen.coordinates,
                })}
              >
                Rapatrier le tribut
              </Button>
            </div>
            <ConfirmButton
              variant="danger"
              disabled={withdraw.isPending}
              onConfirm={() => withdraw.mutate({ occupation_id: occupation.id })}
              consequence="Toute la garnison rentre, le tribut restant revient au propriétaire."
            >
              Lever l'occupation
            </ConfirmButton>
          </div>
          {carriers.length === 0 && (
            <p className="m-0 text-caption text-label">Aucun transporteur dans la garnison : renforcez-la avec des transporteurs pour rapatrier le tribut.</p>
          )}
        </>
      )}
    </article>
  )
}

/** « Occupations »: every occupation of the player, as occupier first, then as owner or ally. */
export const OccupationList: React.FC<{ occupations: OccupationView[] }> = ({ occupations }) => {
  const sorted = [ ...occupations ].sort((a, b) => Number(b.role === 'occupier') - Number(a.role === 'occupier') || a.started_at - b.started_at)
  return (
    <div className="space-y-3">
      {sorted.map(occupation => <OccupationCard key={occupation.id} occupation={occupation} />)}
    </div>
  )
}
