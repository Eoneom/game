import React, { useState } from 'react'
import { CombatStrategy, type OccupationView } from '@eoneom/api-client'

import { ConfirmButton } from '#ui/confirm-button'
import { GameTime } from '#ui/game-time'
import { useNow } from '#hook/now'
import { PlayerLink } from '#player/link'
import { TroopTranslations } from '#troop/translations'
import { MovementCreateCombatStrategy } from '#movement/send/strategy'
import { ResistanceGauge } from '#occupation/gauge'
import { formatIn, hoursToRevolt, immunityText } from '#occupation/format'
import { useLaunchRevolt } from '#occupation/hooks'
import { formatInteger } from '#helpers/number'

interface Props {
  occupation: OccupationView
  /** « Ville occupée » or « Avant-poste occupé ». */
  kind: 'city' | 'outpost'
}

/**
 * The owner's banner over an occupied place (slice 070 §11): who holds it and since when, the resistance and its trend,
 * the garrison's power next to the insurgents' (boosted militia + hidden units), the hidden units, and « Se révolter »
 * with a strategy, outside the 12 h cooldown. An ally of the owner sees the same banner without the revolt.
 */
export const OccupiedBanner: React.FC<Props> = ({ occupation, kind }) => {
  const now = useNow()
  const revolt = useLaunchRevolt()
  const [ strategy, setStrategy ] = useState<CombatStrategy>(CombatStrategy.BALANCED)
  const owner = occupation.role === 'owner'
  const cooldown = occupation.revolt_cooldown_until !== null && occupation.revolt_cooldown_until > now
    ? occupation.revolt_cooldown_until
    : null
  const insurgents = occupation.insurgent_power
  const ratio = insurgents !== null && occupation.garrison_power > 0 ? insurgents / occupation.garrison_power : null
  const automatic = hoursToRevolt(occupation)
  const hidden = occupation.hidden ?? []

  return (
    <section
      aria-label={kind === 'city' ? 'Ville occupée' : 'Avant-poste occupé'}
      className="col-span-full space-y-3 rounded-sm border border-danger/70 bg-danger-deep/40 p-3"
    >
      <p className="m-0 text-heading text-danger">
        {kind === 'city' ? 'Ville occupée' : 'Avant-poste occupé'} par{' '}
        <PlayerLink id={occupation.occupier.id} name={occupation.occupier.name} faction_code={occupation.occupier.faction_code} />{' '}
        <GameTime at={occupation.started_at} />
      </p>
      <ResistanceGauge resistance={occupation.resistance} growth_per_hour={occupation.growth_per_hour} />
      <ul className="m-0 grid list-none gap-1 p-0 text-meta sm:grid-cols-2">
        <li className="flex justify-between gap-2">
          <span className="text-amber-dim">Puissance de la garnison</span>
          <span className="font-mono tabular-nums text-amber">{formatInteger(Math.round(occupation.garrison_power))}</span>
        </li>
        {insurgents !== null && (
          <li className="flex justify-between gap-2">
            <span className="text-amber-dim">Puissance des insurgés</span>
            <span className="font-mono tabular-nums text-amber">
              {formatInteger(Math.round(insurgents))}{ratio !== null ? ` (×${ratio.toLocaleString('fr-FR', { maximumFractionDigits: 2 })})` : ''}
            </span>
          </li>
        )}
        {occupation.insurgent_militia !== null && (
          <li className="flex justify-between gap-2">
            <span className="text-amber-dim">Milice soulevée</span>
            <span className="font-mono tabular-nums text-amber">{occupation.insurgent_militia}</span>
          </li>
        )}
        <li className="flex justify-between gap-2">
          <span className="text-amber-dim">Révolte automatique</span>
          <span className="text-amber">{automatic === null ? 'la résistance ne monte pas' : automatic === 0 ? 'imminente' : formatIn(automatic * 3_600_000)}</span>
        </li>
      </ul>
      {owner && (
        <p className="m-0 text-meta text-amber-dim">
          Unités cachées :{' '}
          <span className="text-amber">
            {hidden.length > 0 ? hidden.map(row => `${row.count} ${TroopTranslations[row.code].name}`).join(', ') : 'aucune'}
          </span>
          <span className="block text-caption text-label">Invisibles pour l'occupant, sauf espionnage. Leur recrutement coûte le double.</span>
        </p>
      )}
      {owner && (
        <div className="space-y-2">
          <MovementCreateCombatStrategy
            strategy={strategy}
            onChange={setStrategy}
            name="revolt_strategy"
            legend="Stratégie des insurgés"
            disabled={cooldown !== null || revolt.isPending}
          />
          <ConfirmButton
            variant="danger"
            disabled={cooldown !== null || revolt.isPending}
            onConfirm={() => revolt.mutate({ occupation_id: occupation.id, combat_strategy: strategy })}
            consequence="Défaite : la résistance chute de 40 et la population attend 12 h avant de se soulever à nouveau."
          >
            Se révolter
          </ConfirmButton>
          {cooldown !== null && (
            <p className="m-0 text-meta text-label">Prochaine révolte possible {formatIn(cooldown - now)}.</p>
          )}
        </div>
      )}
    </section>
  )
}

/**
 * The occupation row of a city or outpost dashboard: the banner while occupied, else « En répit jusqu'à HH:MM » during
 * the 24 h after an occupation ended. Nothing otherwise.
 */
export const PlaceOccupationStatus: React.FC<{
  kind: 'city' | 'outpost'
  occupation: OccupationView | null | undefined
  immune_until: number | null | undefined
}> = ({ kind, occupation, immune_until }) => {
  const now = useNow()
  if (occupation) return <OccupiedBanner occupation={occupation} kind={kind} />
  if (immune_until && immune_until > now) {
    return <p className="col-span-full m-0 text-meta text-terminal" role="status">{immunityText(immune_until)} : aucune occupation possible, les pillages restent permis.</p>
  }
  return null
}
