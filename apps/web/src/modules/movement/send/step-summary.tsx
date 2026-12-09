import React from 'react'
import { CombatStrategy, MovementAction, TroopCode, TroopMovementEstimateDataResponse, TroopRole, troop_role } from '@eoneom/api-client'

import { Button } from '#ui/button'
import { EntityThumb } from '#ui/entity-thumb'
import { formatSpeed } from '#helpers/transform'
import { formatDuration } from '#helpers/duration'
import { formatInteger } from '#helpers/number'
import { useNow } from '#hook/now'
import { TroopTranslations } from '#troop/translations'
import { troopImageSrc } from '#troop/image'
import { CombatStrategyLabels } from '#movement/translations'
import { CargoIcons } from '#movement/cargo-icons'
import { ResourceAmount } from '#ui/resource/resource-amount'
import { formatArrivalClock } from '#movement/clock'
import { formatCellDistance, formatRoute, formatUnitCount, totalUnits } from '#movement/format'
import { MovementSendCargo, SendableAction } from '#movement/send/search'
import { MovementSendSpyPreview } from '#movement/send/spy'
import { MovementCreateWarning } from '#movement/send/warning'
import { MovementCapacityReadout } from '#movement/capacity'
import { isScoutOnlySelection } from '#movement/spy'
import { territoryCrossingNote } from '#territory/format'
import { AMBUSH_SUMMARY, isCombatOrder } from '#movement/send/actions'
import { INTERCEPT_TOO_SLOW, interceptionLine } from '#movement/send/interception'
import { WORLD_EVENT_NAMES, formatSignedPercent } from '#world-event/translations'

/** What happens after an explore (slice 064 §5): scouts alone stay on the cell, a mixed party comes back. */
export const exploreOutcomeLine = (troops: Troops): string => isScoutOnlySelection(troops)
  ? 'Vos éclaireurs resteront en reconnaissance sur place (24 h).'
  : 'Vos troupes rentreront après l\'exploration.'

type Troops = { code: TroopCode; count: number }[]
type Estimate = TroopMovementEstimateDataResponse

const percent = (multiplier: number): number => Math.round((multiplier - 1) * 100)

/** Slice 077 §9: « 1 900/h (en ville : 1 050/h) ». */
export const formatMovementUpkeep = (campaign: number, home: number): string =>
  `${formatInteger(Math.round(campaign))}/h (en ville : ${formatInteger(Math.round(home))}/h)`

/** « Bonus appliqués » of the estimate: Propulsion tactique, Confederation logistics (slices 027, 039). */
export const appliedBonuses = (modifiers: Estimate['modifiers'], troops: Troops): string[] => {
  const roles = troops.filter(troop => troop.count > 0).map(troop => troop_role[troop.code])
  const has_combat = roles.includes(TroopRole.COMBAT)
  return [
    modifiers.propulsion_level > 0 && has_combat ? `Propulsion tactique niv. ${modifiers.propulsion_level}` : null,
    modifiers.non_combat_speed_multiplier > 1 && !has_combat
      ? `Logistique confédérée : +${percent(modifiers.non_combat_speed_multiplier)} % vitesse`
      : null,
    modifiers.carrier_capacity_multiplier > 1 && roles.includes(TroopRole.CARRIER)
      ? `+${percent(modifiers.carrier_capacity_multiplier)} % capacité des transporteurs`
      : null,
    // Slice 050: relic speed (« Couloir de vent », « Périmètre »…), a bonus or a malus.
    modifiers.relic_speed_multiplier !== undefined && modifiers.relic_speed_multiplier !== 1
      ? `Reliques : ${modifiers.relic_speed_multiplier > 1 ? '+' : '−'}${Math.abs(Math.round((modifiers.relic_speed_multiplier - 1) * 100))} % vitesse`
      : null,
  ].filter((bonus): bonus is string => bonus !== null)
}

/** « Vent porteur : durée −20 % », « Tempête radioactive : durée +25 % », « Brume : durée +10 % » (slices 053, 076). */
export const worldEventDurationLines = (lines: Estimate['world_events']): string[] => (lines ?? [])
  .filter(line => line.multiplier !== 1)
  .map(line => `${WORLD_EVENT_NAMES[line.code] ?? 'Événement'} : durée ${formatSignedPercent(line.multiplier)}`)

/** `duration` is in seconds: the arrival is `now + duration × 1000`. */
export const estimatedArrival = (now: number, duration_seconds: number): number => now + Math.ceil(duration_seconds) * 1000

interface Props {
  orderLine: string
  action: SendableAction
  troops: Troops
  cargo: MovementSendCargo
  strategy: CombatStrategy
  distance: number
  estimate: Estimate | undefined
  espionageLevel: number
  /** « Récupérer » (slice 048): how old the amounts are, or first come first served for visible wreckage. */
  wreckageNote?: string | null
  /** « Vendre à la caravane » (slice 053): water earned if every lot sells. */
  caravanRevenue?: number | null
  warnings: React.ComponentProps<typeof MovementCreateWarning>
  /** Simultaneous movements `used / limit` (slice 045), shown here since the side recap is hidden on this step. */
  capacity?: { used: number; limit: number; posts?: number }
  limitReached: boolean
  sending: boolean
  onSend: () => void
  /** « Modifier l'ordre » for a redirection (slice 068 §15). */
  sendLabel?: string
  /** Slice 070: « Piller », « Occuper » or « Libérer » for an attack on a settlement; `null` otherwise. */
  attackModeLabel?: string | null
  /** Slice 070: the target's militia as the latest spy report saw it. */
  knownMilitia?: number | null
}

const Line: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <li className="flex justify-between gap-3">
    <span className="text-amber-dim">{label}</span>
    <span className="text-right font-mono tabular-nums text-amber">{children}</span>
  </li>
)

/** Step 3 (slice 045): what will leave, when it arrives, and the warnings before « Envoyer ». */
export const MovementSendStepSummary: React.FC<Props> = ({
  orderLine,
  action,
  troops,
  cargo,
  strategy,
  distance,
  estimate,
  espionageLevel,
  wreckageNote = null,
  caravanRevenue = null,
  warnings,
  capacity,
  limitReached,
  sending,
  onSend,
  sendLabel = 'Envoyer',
  attackModeLabel = null,
  knownMilitia = null,
}) => {
  const tooSlow = action === MovementAction.INTERCEPT && estimate?.intercept_error === 'too_slow'
  const now = useNow()
  const bonuses = estimate ? appliedBonuses(estimate.modifiers, troops) : []
  const arrival = estimate ? estimatedArrival(now, estimate.duration) : null
  // Slice 065: neutral, no owner named and no alert promised.
  const crossingNote = territoryCrossingNote(action, estimate?.crosses_foreign_territory)

  return (
    <div className="space-y-4">
      <p className="m-0 text-heading text-amber">{orderLine}</p>

      <section className="space-y-1" aria-label="Troupes envoyées">
        <h3 className="m-0 field-label">Troupes · {formatUnitCount(totalUnits(troops))}</h3>
        <ul className="m-0 list-none space-y-1 p-0">
          {troops.map(troop => (
            <li key={troop.code} className="flex items-center gap-2 text-body">
              <EntityThumb src={troopImageSrc(troop.code)} alt="" size="sm" />
              <span className="flex-1 text-amber-dim">{TroopTranslations[troop.code].name}</span>
              <span className="font-mono tabular-nums text-amber">{troop.count}</span>
            </li>
          ))}
        </ul>
      </section>

      {(action === MovementAction.TRANSPORT || action === MovementAction.CARAVAN) && (
        <p className="m-0 text-body text-amber-dim">Cargaison : <CargoIcons resources={cargo} /></p>
      )}
      {caravanRevenue !== null && (
        <p className="m-0 text-body text-amber-dim">
          Recette estimée : <ResourceAmount resource="water" amount={caravanRevenue} className="text-amber" />
          <span className="block text-meta text-label">Vente non garantie si d'autres arrivent avant vous : premier arrivé, premier servi.</span>
        </p>
      )}
      {attackModeLabel && (
        <p className="m-0 text-body text-amber-dim">Mode : <span className="text-amber">{attackModeLabel}</span></p>
      )}
      {knownMilitia !== null && (
        <p className="m-0 text-body text-amber-dim">Milice (dernier rapport) : <span className="font-mono tabular-nums text-amber">{knownMilitia}</span></p>
      )}
      {isCombatOrder(action) && (
        <p className="m-0 text-body text-amber-dim">Stratégie : <span className="text-amber">{CombatStrategyLabels[strategy]}</span></p>
      )}

      {action === MovementAction.INTERCEPT && estimate?.interception && (
        <p className="m-0 text-body text-amber" data-testid="interception-line">{interceptionLine(estimate.interception)}</p>
      )}
      {tooSlow && <p className="m-0 text-body text-danger" role="status">{INTERCEPT_TOO_SLOW}</p>}
      {action === MovementAction.AMBUSH && <p className="m-0 text-body text-amber-dim">{AMBUSH_SUMMARY}</p>}

      <section className="space-y-2 rounded-sm border border-amber/30 p-3" aria-label="Estimation">
        <h3 className="m-0 field-label">Estimation</h3>
        {tooSlow ? (
          <p className="m-0 text-body text-label">Aucune case de son trajet n&apos;est atteinte à temps.</p>
        ) : estimate && arrival !== null ? (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-body">
            {estimate.route
              ? <Line label="Itinéraire">{formatRoute(estimate.route)}</Line>
              : <Line label="Distance">{formatCellDistance(distance)}</Line>}
            <Line label="Vitesse">{formatSpeed(estimate.speed)}</Line>
            {(estimate.regroup ?? 0) > 0 && <Line label="Regroupement">{estimate.regroup} s</Line>}
            <Line label="Durée">{formatDuration(Math.ceil(estimate.duration), 'precise')}</Line>
            <Line label="Arrivée prévue">
              <time dateTime={new Date(arrival).toISOString()} data-testid="estimated-arrival">
                {formatArrivalClock(arrival, now)}
              </time>
            </Line>
            <Line label="Capacité de transport">{estimate.transport_capacity}</Line>
            {bonuses.length > 0 && <Line label="Bonus appliqués">{bonuses.join(' · ')}</Line>}
            {(estimate.upkeep_per_hour ?? 0) > 0 && (
              <Line label="Entretien en campagne">{formatMovementUpkeep(estimate.upkeep_per_hour ?? 0, estimate.upkeep_per_hour_en_ville ?? 0)}</Line>
            )}
            {worldEventDurationLines(estimate.world_events).length > 0 && (
              <Line label="Événements">{worldEventDurationLines(estimate.world_events).join(' · ')}</Line>
            )}
          </ul>
        ) : (
          <p className="m-0 text-body text-label">Calcul de l&apos;estimation…</p>
        )}
      </section>

      {wreckageNote && <p className="m-0 text-body text-amber-dim">{wreckageNote}</p>}
      {action === MovementAction.EXPLORE && <p className="m-0 text-body text-amber-dim">{exploreOutcomeLine(troops)}</p>}

      {action === MovementAction.SPY && (
        <MovementSendSpyPreview espionageLevel={espionageLevel} scoutCount={totalUnits(troops)} />
      )}

      {capacity && <MovementCapacityReadout used={capacity.used} limit={capacity.limit} posts={capacity.posts} />}

      {crossingNote && <p className="m-0 text-body text-amber-dim">{crossingNote}</p>}
      <MovementCreateWarning {...warnings} />

      <Button onClick={onSend} disabled={limitReached || sending || tooSlow} className="w-full">
        {sendLabel}
      </Button>
    </div>
  )
}
