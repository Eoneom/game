import React from 'react'
import type { ReportOccupationMetadata } from '@eoneom/api-client'

import { CoordinatesLink } from '#ui/coordinates-link'
import { ResourceList } from '#ui/resource/resource-list'
import { GameTime } from '#ui/game-time'
import { formatDuration } from '#helpers/duration'
import { PlayerLink } from '#player/link'
import { OCCUPATION_END_LABELS, OCCUPATION_POLICY_LABELS, formatIn, formatTrend } from '#occupation/format'
import { ATTACK_MODE_LABELS } from '#movement/send/attack-mode'
import { Report } from '#types'
import { formatInteger } from '#helpers/number'
import type { ReportContext } from '#communication/report/context'
import {
  placePhrase,
  plural,
  ReportBuilder,
  ReportFact,
  ReportPlace,
  ReportTone,
  ReportTroopList,
  resolvePlace,
  sumCounts,
} from '#communication/report/layout'

type Place = Pick<ReportOccupationMetadata, 'location' | 'coordinates' | 'owner_player_id' | 'occupier_player_id'>
type Role = 'owner' | 'occupier' | null

/** The viewer's side (slice 075 §3.4), from the onboarding answer's player id; `null` while unknown. */
const roleOf = (place: Place, context: ReportContext): Role => {
  if (!context.viewerId) return null
  if (context.viewerId === place.owner_player_id) return 'owner'
  return context.viewerId === place.occupier_player_id ? 'occupier' : null
}

const resolved = (place: Place, context: ReportContext) => resolvePlace(place.coordinates, context.directory, {
  name: place.location.name,
  outpost: place.location.kind === 'outpost',
})

/** `{nom du lieu}`: the location name, or « l'avant-poste » + coordinates (« L'avant-poste » to open a sentence). */
const placeName = (place: Place, capital: boolean): React.ReactNode => place.location.name
  ?? <>{capital ? 'L\'avant-poste' : 'l\'avant-poste'} <CoordinatesLink coordinates={place.coordinates} /></>

const ownerLink = (occupation: { owner_player_id: string, owner_name: string }) =>
  <PlayerLink id={occupation.owner_player_id} name={occupation.owner_name} />
const occupierLink = (occupation: { occupier_player_id: string, occupier_name: string }) =>
  <PlayerLink id={occupation.occupier_player_id} name={occupation.occupier_name} />

/** `occupation` (slice 070 §9): a start, an end or a policy change, told from the viewer's side. */
export const occupationView: ReportBuilder = (report, context) => {
  const occupation = report.occupation
  if (!occupation) return null
  const role = roleOf(occupation, context)
  const where = placePhrase(resolved(occupation, context))
  const place_fact: ReportFact = { label: 'Lieu', value: <ReportPlace place={resolved(occupation, context)} /> }
  const owner_fact: ReportFact = { label: 'Propriétaire', value: ownerLink(occupation) }
  const occupier_fact: ReportFact = { label: 'Occupant', value: occupierLink(occupation) }

  if (occupation.event === 'started') {
    const tone: ReportTone = role === 'occupier' ? 'success' : role === 'owner' ? 'alert' : 'neutral'
    return {
      headline: role === 'occupier'
        ? <>Vous occupez {placeName(occupation, false)}</>
        : role === 'owner' ? <>{occupierLink(occupation)} occupe {placeName(occupation, false)}</> : <>Occupation {where}</>,
      tone,
      facts: [
        place_fact,
        { label: 'Début', value: <GameTime at={occupation.started_at} /> },
        ...(role === 'occupier' ? [ owner_fact ] : role === 'owner' ? [ occupier_fact ] : [ owner_fact, occupier_fact ]),
      ],
      details: <p>La garnison tient le lieu. Rien n&apos;est détruit ni transféré : la population résiste, l&apos;occupant prélève un tribut.</p>,
    }
  }

  if (occupation.event === 'ended') {
    const reason = occupation.end_reason ? OCCUPATION_END_LABELS[occupation.end_reason].toLowerCase() : 'occupation terminée'
    const facts: (ReportFact | null)[] = [
      occupation.duration_ms !== null ? { label: 'Durée', value: formatDuration(Math.round(occupation.duration_ms / 1000)) } : null,
      occupation.tribute_hauled !== null ? { label: 'Tribut rapatrié', value: `${formatInteger(Math.round(occupation.tribute_hauled))} ressources` } : null,
      occupation.tribute_returned ? { label: 'Tribut rendu', value: <ResourceList amounts={occupation.tribute_returned} empty="rien" /> } : null,
      occupation.end_reason !== 'replaced' ? { label: 'Répit', value: 'aucune occupation pendant 24 h' } : null,
    ]
    return {
      headline: role === 'occupier'
        ? <>Fin de votre occupation {where} : {reason}</>
        : role === 'owner' ? <>{placeName(occupation, true)} est libre : {reason}</> : <>Fin d&apos;occupation {where}</>,
      tone: role === 'owner' ? 'success' : 'neutral',
      facts: facts.filter((fact): fact is ReportFact => fact !== null),
      details: <p>Propriétaire : {ownerLink(occupation)} · Occupant : {occupierLink(occupation)}</p>,
    }
  }

  const policy = occupation.policy ? OCCUPATION_POLICY_LABELS[occupation.policy] : '—'
  return {
    headline: occupation.previous_policy
      ? <>Politique de tribut {where} : {OCCUPATION_POLICY_LABELS[occupation.previous_policy]} → {policy}</>
      : <>Politique de tribut {where} : {policy}</>,
    tone: 'neutral',
    facts: [ place_fact, occupier_fact ],
  }
}

/** `occupation_sabotage` (slice 070 §9): the garrison's losses of the last 6 h and the resistance trend. */
export const occupationSabotageView: ReportBuilder = (report, context) => {
  const sabotage = report.occupation_sabotage
  if (!sabotage) return null
  const role = roleOf(sabotage, context)
  const where = placePhrase(resolved(sabotage, context))
  const hours = Math.max(1, (sabotage.period_end - sabotage.period_start) / 3_600_000)
  const trend = (sabotage.resistance_to - sabotage.resistance_from) / hours
  const total = sumCounts(sabotage.losses)
  const tone: ReportTone = total === 0 || !role ? 'neutral' : role === 'occupier' ? 'failure' : 'success'
  return {
    headline: !role
      ? <>Sabotage {where}</>
      : total > 0
        ? <>Sabotage {where} : {plural(total, 'unité de la garnison perdue', 'unités de la garnison perdues')}</>
        : <>Sabotage {where} : aucune perte</>,
    tone,
    facts: [
      {
        label: 'Résistance',
        value: `${Math.round(sabotage.resistance_from)} → ${Math.round(sabotage.resistance_to)} (${formatTrend(trend)})`,
      },
      { label: 'Période', value: <><GameTime at={sabotage.period_start} /> → <GameTime at={sabotage.period_end} /></> },
    ],
    details: (
      <>
        <p>Propriétaire : {ownerLink(sabotage)} · Occupant : {occupierLink(sabotage)}</p>
        {total > 0
          ? <ReportTroopList lines={sabotage.losses.filter(line => line.count > 0)} own={role === 'occupier'} label="Pertes de la garnison" />
          : <p>Aucune perte de la garnison.</p>}
      </>
    ),
  }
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
