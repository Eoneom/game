import React from 'react'
import type { ReportOccupationMetadata, ReportOccupationSabotageMetadata } from '@eoneom/api-client'

import { LayoutDetailsContent } from '#ui/layout/details/content'
import { CoordinatesLink } from '#ui/coordinates-link'
import { ResourceList } from '#ui/resource/resource-list'
import { GameTime } from '#ui/game-time'
import { formatDuration } from '#helpers/duration'
import { TroopTranslations } from '#troop/translations'
import { OCCUPATION_END_LABELS, OCCUPATION_POLICY_LABELS, formatIn, formatTrend } from '#occupation/format'
import { ATTACK_MODE_LABELS } from '#movement/send/attack-mode'
import { Report } from '#types'
import { formatInteger } from '#helpers/number'

type Place = Pick<ReportOccupationMetadata, 'location' | 'coordinates'>

/** « Rivebrune (10, 12) » / « l'avant-poste (4, 7) », the coordinates as a link (slice 067). */
const PlaceLabel: React.FC<{ place: Place }> = ({ place }) => (
  <>
    {place.location.name ?? (place.location.kind === 'city' ? 'la ville' : 'l\'avant-poste')}{' '}
    <CoordinatesLink coordinates={place.coordinates} />
  </>
)

/** Title of an `occupation` report by its event. */
const occupationReportTitle = (event: ReportOccupationMetadata['event']): string =>
  event === 'started' ? 'Occupation' : event === 'ended' ? 'Fin d\'occupation' : 'Politique de tribut'

/** `occupation` report (slice 070 §9): a start, an end (reason, duration, tribute hauled) or a policy change. */
export const OccupationReportDetails: React.FC<{
  occupation: ReportOccupationMetadata & { owner_name: string, occupier_name: string }
}> = ({ occupation }) => (
  <LayoutDetailsContent>
    <h1>{occupationReportTitle(occupation.event)}</h1>
    <p className="details-meta">
      Lieu : <PlaceLabel place={occupation} />
    </p>
    <p className="details-meta">Propriétaire : {occupation.owner_name} · Occupant : {occupation.occupier_name}</p>
    {occupation.event === 'started' && (
      <>
        <p className="details-meta">Début : <GameTime at={occupation.started_at} /></p>
        <p className="details-meta">
          La garnison tient le lieu. Rien n&apos;est détruit ni transféré : la population résiste, l&apos;occupant prélève un tribut.
        </p>
      </>
    )}
    {occupation.event === 'ended' && (
      <>
        {occupation.end_reason && <p className="details-meta">Raison : {OCCUPATION_END_LABELS[occupation.end_reason]}</p>}
        {occupation.duration_ms !== null && (
          <p className="details-meta">Durée : {formatDuration(Math.round(occupation.duration_ms / 1000))}</p>
        )}
        {occupation.tribute_hauled !== null && (
          <p className="details-meta">Tribut rapatrié au total : <span className="font-mono tabular-nums text-amber">{formatInteger(Math.round(occupation.tribute_hauled))}</span> ressources</p>
        )}
        {occupation.tribute_returned && (
          <p className="details-meta">Tribut rendu au lieu : <ResourceList amounts={occupation.tribute_returned} /></p>
        )}
        {occupation.end_reason !== 'replaced' && <p className="details-meta">Le lieu entre en répit : aucune occupation pendant 24 h.</p>}
      </>
    )}
    {occupation.event === 'policy' && occupation.policy && (
      <p className="details-meta">
        {occupation.previous_policy ? `${OCCUPATION_POLICY_LABELS[occupation.previous_policy]} → ` : ''}{OCCUPATION_POLICY_LABELS[occupation.policy]}
      </p>
    )}
  </LayoutDetailsContent>
)

/** `occupation_sabotage` report (slice 070 §9): the garrison's losses of the last 6 h and the resistance trend. */
export const OccupationSabotageReportDetails: React.FC<{
  sabotage: ReportOccupationSabotageMetadata & { owner_name: string, occupier_name: string }
}> = ({ sabotage }) => {
  const hours = Math.max(1, (sabotage.period_end - sabotage.period_start) / 3_600_000)
  const trend = (sabotage.resistance_to - sabotage.resistance_from) / hours
  const total = sabotage.losses.reduce((sum, row) => sum + row.count, 0)
  return (
    <LayoutDetailsContent>
      <h1>Sabotage</h1>
      <p className="details-meta">
        Lieu : <PlaceLabel place={sabotage} />
      </p>
      <p className="details-meta">Propriétaire : {sabotage.owner_name} · Occupant : {sabotage.occupier_name}</p>
      <p className="details-meta">Période : <GameTime at={sabotage.period_start} /> → <GameTime at={sabotage.period_end} /></p>
      <p className="details-meta">
        Résistance : {Math.round(sabotage.resistance_from)} → {Math.round(sabotage.resistance_to)} ({formatTrend(trend)})
      </p>
      {total > 0 ? (
        <ul className="m-0 list-none space-y-0.5 p-0 text-meta">
          {sabotage.losses.map(row => (
            <li key={row.code}>
              <span className="font-mono tabular-nums text-amber">{row.count}</span> {TroopTranslations[row.code].name} perdu{row.count > 1 ? 's' : ''}
            </li>
          ))}
        </ul>
      ) : (
        <p className="details-meta">Aucune perte de la garnison.</p>
      )}
    </LayoutDetailsContent>
  )
}


type BattleMetadata = NonNullable<Report['battle']>

/** « Milice : 12 tombés » from the defender loss lines (slice 070 §9: the militia is shown in battle reports). */
export const militiaLossLine = (lines: BattleMetadata['casualties_defender']): string | null => {
  const fallen = lines.reduce((sum, line) => sum + (line.kind === 'militia' ? line.count : 0), 0)
  return fallen > 0 ? `Milice : ${fallen} défenseur${fallen > 1 ? 's' : ''} civil${fallen > 1 ? 's' : ''} tombé${fallen > 1 ? 's' : ''}` : null
}

/** The occupation lines of a battle report (slice 070): mode, start, end, raid fallback, revolt aftermath. */
export const battleOccupationLines = (occupation: BattleMetadata['outcome']['occupation'], now: number): string[] => {
  if (!occupation) return []
  return [
    occupation.mode ? `Ordre : ${ATTACK_MODE_LABELS[occupation.mode]}` : null,
    occupation.raid_reason === 'immune' ? 'Lieu en répit : l\'attaque s\'est faite en pillage.' : null,
    occupation.started ? 'Occupation commencée : la garnison tient le lieu.' : null,
    occupation.ended ? `Fin de l'occupation : ${OCCUPATION_END_LABELS[occupation.ended].toLowerCase()}` : null,
    occupation.survivors_home ? 'Tous les survivants rentrent avec le butin.' : null,
    occupation.resistance_after !== undefined ? `Résistance après la bataille : ${Math.round(occupation.resistance_after)}` : null,
    occupation.cooldown_until && occupation.cooldown_until > now ? `Prochaine révolte possible ${formatIn(occupation.cooldown_until - now)}` : null,
  ].filter((line): line is string => line !== null)
}
