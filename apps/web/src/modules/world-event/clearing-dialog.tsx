import React, { useEffect, useMemo, useRef, useState } from 'react'
import { TechnologyCode, type ClearingRefusal, type ClearingTarget, type WorldEventView } from '@eoneom/api-client'

import { useListCities } from '#city/hooks'
import { useLocation } from '#location/context'
import { useNow } from '#hook/now'
import { translateError } from '#helpers/error-translations'
import { formatCoordinates } from '#helpers/coordinates'
import { ConfirmButton } from '#ui/confirm-button'
import { CoordinatesLink } from '#ui/coordinates-link'
import { useDialogFocus } from '#ui/dialog-focus'
import { GameTime } from '#ui/game-time'
import { ResourceList } from '#ui/resource/resource-list'
import { EmptyState, Loading } from '#ui/state'
import { formatDetail } from '#ui/shell/detail'
import { formatWindow } from '#world-event/drift'
import { useClearingOptions, useLaunchClearing, useMeteorologyLevel } from '#world-event/hooks'

/** Copy of the seeding dialog (slice 076). */
const CLEARING_COPY = {
  title: (code: string) => code === 'mist' ? 'Ensemencer la brume' : 'Ensemencer la tempête',
  intro: 'Des fusées chargées de sels d\'argent percent le nuage au-dessus d\'un emplacement. La trouée tient jusqu\'à ce que le nuage s\'éloigne, 8 h au plus.',
  from: 'Depuis',
  target: 'Au-dessus de',
  radius: 'Rayon',
  end: 'Fin prévue',
  cost: 'Coût',
  submit: 'Ensemencer',
  close: 'Fermer',
  locked: 'Recherchez Météorologie pour ensemencer les nuages.',
  noTarget: 'Aucun de vos emplacements ni de ceux de vos alliés à 10 cases au plus n\'est sur la route du nuage.',
  remaining: (count: number) => `${count} ensemencement${count > 1 ? 's' : ''} restant${count > 1 ? 's' : ''} sur cet événement`,
  done: 'Trouée ouverte.',
} as const

/** Why a target cannot be seeded now (slice 076 §5.2). */
const CLEARING_REFUSAL_LABELS: Record<ClearingRefusal, string> = {
  'not-covered-yet': 'pas encore sous le nuage',
  exists: 'trouée déjà ouverte',
  limit: 'limite de 3 atteinte',
  'not-enough-resources': 'ressources insuffisantes',
}

/** « 1 case », « 2 cases ». */
const radiusLabel = (radius: number): string => `${radius} case${radius > 1 ? 's' : ''}`

/** « Aube (12, 40) · vous · de 14:20 à 19:05 », with the reason when not available. */
const targetOptionLabel = (target: ClearingTarget, now: number): string => [
  `${target.name ?? 'Avant-poste'} ${formatCoordinates(target.coordinates)}`,
  target.relation === 'mine' ? 'vous' : target.owner_name,
  target.window ? formatWindow(target.window, now) : null,
  target.reason ? CLEARING_REFUSAL_LABELS[target.reason] : null,
].filter(Boolean).join(' · ')

const targetKey = (target: Pick<ClearingTarget, 'kind' | 'id'>): string => `${target.kind}:${target.id}`

interface Props {
  event: Pick<WorldEventView, 'id' | 'code'>
  /** The place to protect, prefilled from a chip or the map. */
  initialTarget?: { kind: 'city' | 'outpost', id: string }
  onClose: () => void
}

/**
 * Seeding dialog (slice 076): from one of the player's cities, open a Trouée in a storm or a mist above one of their
 * or their allies' places within 10 cells. Without Météorologie, a short notice with a link to the technology.
 */
export const ClearingDialog: React.FC<Props> = ({ event, initialTarget, onClose }) => {
  const now = useNow(30_000)
  const meteorology = useMeteorologyLevel()
  const { cityId } = useLocation()
  const { data: cities } = useListCities()
  const ownCities = useMemo(() => {
    const list = cities?.cities ?? []
    // The current city first (slice 076 « Depuis »).
    return [ ...list.filter(city => city.id === cityId), ...list.filter(city => city.id !== cityId) ]
  }, [ cities, cityId ])
  const [ fromId, setFromId ] = useState<string | null>(null)
  const launchCityId = fromId ?? ownCities[0]?.id ?? null
  const { data: options, error, isPending } = useClearingOptions(meteorology >= 1 ? event.id : null, launchCityId)
  const [ chosen, setChosen ] = useState<string | null>(initialTarget ? targetKey(initialTarget) : null)
  const launch = useLaunchClearing(event.id)
  const dialogRef = useRef<HTMLElement>(null)
  const onKeyDown = useDialogFocus(dialogRef, { onEscape: onClose })
  useEffect(() => {
    dialogRef.current?.focus()
  }, [])

  const targets = options?.targets ?? []
  const selected = targets.find(target => targetKey(target) === chosen)
    ?? targets.find(target => target.available)
    ?? null

  let body: React.ReactNode
  if (meteorology < 1) {
    const cta = launchCityId
      ? { label: 'Voir Météorologie', to: '/city/$cityId/base/technology', params: { cityId: launchCityId }, search: { detail: formatDetail('technology', TechnologyCode.METEOROLOGY) } }
      : undefined
    body = <EmptyState cta={cta}>{CLEARING_COPY.locked}</EmptyState>
  } else if (!launchCityId) {
    body = <EmptyState>{CLEARING_COPY.noTarget}</EmptyState>
  } else if (isPending) {
    body = <Loading />
  } else if (!options) {
    body = <p className="m-0 text-body text-danger">{translateError(error?.message ?? 'world-event:not-found')}</p>
  } else {
    body = (
      <form className="space-y-3" onSubmit={submitEvent => submitEvent.preventDefault()}>
        <div className="space-y-1">
          <label htmlFor="clearing-from" className="field-label">{CLEARING_COPY.from}</label>
          <select id="clearing-from" className="field-input" value={launchCityId} onChange={change => setFromId(change.target.value)}>
            {ownCities.map(city => <option key={city.id} value={city.id}>{city.name} {formatCoordinates(city.coordinates)}</option>)}
          </select>
        </div>
        {targets.length === 0 ? <EmptyState>{CLEARING_COPY.noTarget}</EmptyState> : (
          <>
            <div className="space-y-1">
              <label htmlFor="clearing-target" className="field-label">{CLEARING_COPY.target}</label>
              <select
                id="clearing-target"
                className="field-input"
                value={selected ? targetKey(selected) : ''}
                onChange={change => setChosen(change.target.value)}
              >
                {targets.map(target => (
                  <option key={targetKey(target)} value={targetKey(target)} disabled={!target.available}>
                    {targetOptionLabel(target, now)}
                  </option>
                ))}
              </select>
            </div>
            <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-meta text-ink">
              {selected ? (
                <>
                  <dt className="text-label">{CLEARING_COPY.target}</dt>
                  <dd className="m-0">{selected.name ?? 'Avant-poste'} <CoordinatesLink coordinates={selected.coordinates} /></dd>
                </>
              ) : null}
              <dt className="text-label">{CLEARING_COPY.radius}</dt>
              <dd className="m-0">{radiusLabel(options.radius)}</dd>
              {selected?.ends_at ? (
                <>
                  <dt className="text-label">{CLEARING_COPY.end}</dt>
                  <dd className="m-0">vers <GameTime at={selected.ends_at} /></dd>
                </>
              ) : null}
              {selected ? (
                <>
                  <dt className="text-label">{CLEARING_COPY.cost}</dt>
                  <dd className="m-0"><ResourceList amounts={selected.cost} /></dd>
                </>
              ) : null}
            </dl>
            <p className="m-0 text-meta text-label">{CLEARING_COPY.remaining(options.remaining)}</p>
            <ConfirmButton
              variant="primary"
              disabled={!selected?.available || launch.isPending}
              onConfirm={() => {
                if (!selected) return
                launch.mutate({ city_id: launchCityId, target: { kind: selected.kind, id: selected.id } }, { onSuccess: onClose })
              }}
            >
              {CLEARING_COPY.submit}
            </ConfirmButton>
          </>
        )}
      </form>
    )
  }

  return (
    <div className="flex flex-1 items-start justify-center p-4">
      <section
        ref={dialogRef}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        role="dialog"
        aria-modal="false"
        aria-labelledby="clearing-dialog-title"
        className="surface-panel w-full max-w-xl space-y-3 border-edge p-4"
      >
        <header className="flex items-center justify-between gap-2">
          <h2 id="clearing-dialog-title" className="m-0 text-heading text-amber">{CLEARING_COPY.title(event.code)}</h2>
          <button type="button" onClick={onClose} className="cursor-pointer rounded-sm border border-rust/50 px-2 py-1 text-meta text-amber-dim hover:text-amber">
            {CLEARING_COPY.close}
          </button>
        </header>
        <p className="m-0 text-body text-ink">{CLEARING_COPY.intro}</p>
        {body}
      </section>
    </div>
  )
}
