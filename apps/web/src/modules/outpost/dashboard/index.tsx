import React from 'react'
import { useNavigate } from '@tanstack/react-router'
import { OutpostType } from '@eoneom/api-client'

import { CoordinatesLink } from '#ui/coordinates-link'
import { useSettleCity } from '#city/hooks'
import { DASHBOARD_GRID_CLASS, DashboardCard, queryCardState } from '#location/dashboard/card'
import { IncomingAlert } from '#location/dashboard/incoming-alert'
import { ObjectivesStrip } from '#location/dashboard/objectives-strip'
import { LocationMovementsCard } from '#location/dashboard/movements-card'
import { OutpostProductionCard } from '#location/dashboard/production-card'
import { useAbandonOutpost, useGetOutpost, useSetOutpostCombatStrategy, useSetOutpostPermanent } from '#outpost/hooks'
import { OutpostSettle } from '#outpost/settle'
import { GarrisonCombatStrategy } from '#troop/garrison-strategy'
import { useListOutpostTroops } from '#troop/hooks'
import { Button } from '#ui/button'
import { ConfirmButton } from '#ui/confirm-button'
import { OutpostTerraformCard } from '#terraform/outpost-card'
import { MilitiaCard } from '#occupation/militia-card'
import { PlaceOccupationStatus } from '#occupation/owner-banner'

const OutpostStatusCard: React.FC<{ outpostId: string }> = ({ outpostId }) => {
  const query = useGetOutpost(outpostId)
  const outpost = query.data?.id === outpostId ? query.data : undefined
  const setPermanent = useSetOutpostPermanent(outpostId)
  const settleCity = useSettleCity()
  const navigate = useNavigate()
  // `void`: the router reports a failed navigation itself (error component); nothing waits for it.
  const abandon = useAbandonOutpost(outpostId, () => { void navigate({ to: '/' }) })
  const permanent = outpost?.type === OutpostType.PERMANENT

  return (
    <DashboardCard
      title="Statut"
      state={queryCardState({ data: outpost, isError: query.isError })}
      onRetry={() => void query.refetch()}
    >
      <div className="space-y-3">
        <p className="m-0 text-meta text-label">
          Type <span className="text-body text-amber">{permanent ? 'Permanent' : 'Temporaire'}</span>
        </p>
        {permanent ? (
          <p className="m-0 text-meta text-amber-dim">Avant-poste permanent — production active.</p>
        ) : (
          <>
            <p className="m-0 text-meta text-amber-dim">Temporaire — rendez-le permanent pour produire.</p>
            <Button onClick={() => setPermanent.mutate()}>Rendre permanent</Button>
            <OutpostSettle outpostId={outpostId} onSettle={name => settleCity.mutate(name)} />
          </>
        )}
        <div className="border-t border-edge pt-3">
          <ConfirmButton
            variant="danger"
            disabled={abandon.isPending}
            consequence="Ses troupes rentrent à la ville la plus proche, son stock est perdu et la case redevient libre."
            onConfirm={() => abandon.mutate()}
          >
            Abandonner l'avant-poste
          </ConfirmButton>
        </div>
      </div>
    </DashboardCard>
  )
}

const OutpostGarrisonCard: React.FC<{ outpostId: string }> = ({ outpostId }) => {
  const query = useGetOutpost(outpostId)
  const outpost = query.data?.id === outpostId ? query.data : undefined
  const { data: troops } = useListOutpostTroops(outpostId)
  const setCombatStrategy = useSetOutpostCombatStrategy(outpostId)
  const units = troops?.reduce((sum, troop) => sum + troop.count, 0)
  const onRoutes = troops?.reduce((sum, troop) => sum + (troop.route_reserved ?? 0), 0) ?? 0

  return (
    <DashboardCard
      title="Garnison"
      to="/outpost/$outpostId/troop"
      params={{ outpostId }}
      state={queryCardState({ data: outpost, isError: query.isError })}
      onRetry={() => void query.refetch()}
    >
      {outpost ? (
        <div className="space-y-3">
          {units !== undefined ? (
            <p className="m-0 text-meta text-label">
              <span className="font-mono text-body tabular-nums text-amber">{units}</span> unité{units > 1 ? 's' : ''} stationnée{units > 1 ? 's' : ''}
              {onRoutes > 0 ? <>, dont <span className="font-mono tabular-nums text-amber">{onRoutes}</span> sur une route</> : null}
            </p>
          ) : null}
          <GarrisonCombatStrategy
            framed={false}
            strategy={outpost.default_combat_strategy}
            pending={setCombatStrategy.isPending}
            onChange={strategy => setCombatStrategy.mutate(strategy)}
          />
        </div>
      ) : null}
    </DashboardCard>
  )
}

/**
 * Outpost home `/outpost/$outpostId` (slice 042): the dashboard reduced to what outposts have — incoming attacks,
 * stocks, status (permanent / settle), garrison, improvements (slice 060) and movements.
 */
export const OutpostDashboard: React.FC<{ outpostId: string }> = ({ outpostId }) => {
  const { data } = useGetOutpost(outpostId)
  const outpost = data?.id === outpostId ? data : undefined
  const location = { kind: 'outpost' as const, id: outpostId }

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-baseline gap-3 border-b border-rust/50 pb-3">
        <h1 className="m-0 text-page text-amber">Avant-poste</h1>
        {outpost ? (
          <CoordinatesLink coordinates={outpost.coordinates} className="text-meta" />
        ) : (
          <div aria-busy="true" className="h-4 w-16 rounded-sm bg-chrome-3 animate-pulse motion-reduce:animate-none" />
        )}
      </header>

      <div className={DASHBOARD_GRID_CLASS}>
        <IncomingAlert location={location} />
        <PlaceOccupationStatus kind="outpost" occupation={outpost?.occupation} immune_until={outpost?.occupation_immune_until} />
        <ObjectivesStrip location={location} />
        <OutpostProductionCard outpostId={outpostId} />
        <OutpostStatusCard outpostId={outpostId} />
        <OutpostGarrisonCard outpostId={outpostId} />
        {outpost?.type === OutpostType.PERMANENT ? <MilitiaCard militia={outpost.militia} loading={false} /> : null}
        <OutpostTerraformCard outpostId={outpostId} />
        <LocationMovementsCard
          origin={location}
          coordinates={outpost?.coordinates}
          routeShortcut={outpost?.type === OutpostType.PERMANENT}
        />
      </div>
    </section>
  )
}
