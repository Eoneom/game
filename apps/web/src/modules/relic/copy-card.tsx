import React, { useState } from 'react'
import type { RelicCityView, RelicCopyView, RelicDataResponse } from '@eoneom/api-client'

import { formatCoordinates } from '#helpers/coordinates'
import { formatDayMonth } from '#helpers/transform'
import { Button } from '#ui/button'
import { EntityThumb } from '#ui/entity-thumb'
import { relicImageSrc } from '#relic/image'
import { RelicPowerRow } from '#relic/power-row'
import { useCancelRelicRebuild, useCancelRelicStudy, useStudyRelic, useTransferRelic } from '#relic/hooks'
import { RelicAcquiredViaLabels, formatRemaining } from '#relic/translations'
import { RelicCost } from '#relic/cost'
import { formatResources } from '#ui/resource/format'

/** « Étudier » / « Éveiller » of a held copy, with the Reliquaire level they need. */
const StudyActions: React.FC<{
  copy: RelicCopyView
  city?: RelicCityView
  rules: RelicDataResponse['rules']
  now: number
}> = ({ copy, city, rules, now }) => {
  const study = useStudyRelic()
  const cancel = useCancelRelicStudy()
  const level = city?.reliquary_level ?? 0
  if (copy.study) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-meta text-amber">
          {copy.study.kind === 'awaken' ? 'Éveil' : 'Étude'} en cours : encore {formatRemaining(copy.study.finishes_at, now)}
        </span>
        <Button variant="ghost" disabled={cancel.isPending} onClick={() => cancel.mutate({ copy_id: copy.id })}>Annuler</Button>
      </div>
    )
  }
  if (copy.state !== 'held') return null
  const hidden_left = copy.powers.some(power => !power.revealed)
  const study_ms = rules.study_duration_ms[Math.min(level, rules.study_duration_ms.length - 1)] ?? 0
  return (
    <div className="flex flex-wrap gap-2">
      {hidden_left && (
        <Button
          variant="ghost"
          disabled={level < rules.study_level || study.isPending}
          aria-label={level < rules.study_level ? undefined : `Étudier · ${formatResources(rules.study_cost)} · ${formatRemaining(now + study_ms, now)}`}
          onClick={() => study.mutate({ copy_id: copy.id, kind: 'study' })}
        >
          {level < rules.study_level
            ? `Étudier · Reliquaire niv. ${rules.study_level}`
            : <>Étudier · <RelicCost cost={rules.study_cost} cityId={copy.city.id} /> · {formatRemaining(now + study_ms, now)}</>}
        </Button>
      )}
      {copy.dormant && (
        <Button
          variant="ghost"
          disabled={level < rules.awaken_level || study.isPending}
          aria-label={level < rules.awaken_level ? undefined : `Éveiller · ${formatResources(rules.awaken_cost)} · ${formatRemaining(now + rules.awaken_duration_ms, now)}`}
          onClick={() => study.mutate({ copy_id: copy.id, kind: 'awaken' })}
        >
          {level < rules.awaken_level
            ? `Éveiller · Reliquaire niv. ${rules.awaken_level}`
            : <>Éveiller · <RelicCost cost={rules.awaken_cost} cityId={copy.city.id} /> · {formatRemaining(now + rules.awaken_duration_ms, now)}</>}
        </Button>
      )}
    </div>
  )
}

/** « Transférer vers… » another city of the holder (24 h between two transfers). */
const TransferAction: React.FC<{ copy: RelicCopyView, cities: RelicCityView[], now: number }> = ({ copy, cities, now }) => {
  const transfer = useTransferRelic()
  const targets = cities.filter(city => city.id !== copy.city.id)
  const [ target, setTarget ] = useState<string>('')
  if (copy.state !== 'held' || targets.length === 0) return null
  const waiting = copy.transfer_available_at !== null && copy.transfer_available_at > now
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-56">
        <select aria-label="Ville de destination" className="field-input" value={target} onChange={event => setTarget(event.target.value)}>
          <option value="">Transférer vers…</option>
          {targets.map(city => <option key={city.id} value={city.id}>{city.name} {formatCoordinates(city.coordinates)}</option>)}
        </select>
      </span>
      <Button
        variant="ghost"
        disabled={!target || waiting || transfer.isPending}
        onClick={() => transfer.mutate({ copy_id: copy.id, city_id: target })}
      >
        Transférer
      </Button>
      {waiting && copy.transfer_available_at && <span className="text-meta text-label">Possible dans {formatRemaining(copy.transfer_available_at, now)}</span>}
    </div>
  )
}

/** One copy in a city panel: art, powers, study, transfer, transit or rebuild progress (slice 050). */
export const RelicCopyCard: React.FC<{
  copy: RelicCopyView
  data: RelicDataResponse
  now: number
}> = ({ copy, data, now }) => {
  const cancelRebuild = useCancelRelicRebuild()
  const city = data.cities.find(candidate => candidate.id === copy.city.id)
  return (
    <article className="space-y-2 rounded-sm border border-rust/40 p-3" aria-label={copy.relic_name}>
      <header className="flex gap-3">
        <EntityThumb src={relicImageSrc(copy.relic_code)} alt="" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="m-0 flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-heading uppercase tracking-wide text-amber">{copy.relic_name}</span>
            <span className="text-meta text-label">Exemplaire {copy.copy_index}/3</span>
          </p>
          {copy.acquired_at && copy.acquired_via && (
            <p className="m-0 text-meta text-amber-dim">Acquis le {formatDayMonth(copy.acquired_at)} {RelicAcquiredViaLabels[copy.acquired_via]}</p>
          )}
          {copy.dormant && <p className="m-0 text-meta text-label">En sommeil : aucun pouvoir n&apos;agit.</p>}
          {copy.transit && <p className="m-0 text-meta text-amber">En transfert : arrivée dans {formatRemaining(copy.transit.arrive_at, now)}</p>}
        </div>
      </header>
      {copy.state === 'reserved' && copy.rebuild_finishes_at ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-meta text-amber">Reconstitution : encore {formatRemaining(copy.rebuild_finishes_at, now)}</span>
          <Button variant="ghost" disabled={cancelRebuild.isPending} onClick={() => cancelRebuild.mutate({ city_id: copy.city.id })}>Annuler</Button>
        </div>
      ) : (
        <ul className="m-0 list-none space-y-2 p-0">
          {copy.powers.map(power => (
            <RelicPowerRow key={power.id} power={power} copy={copy} now={now} defaultTarget={copy.city.coordinates} />
          ))}
        </ul>
      )}
      <StudyActions copy={copy} city={city} rules={data.rules} now={now} />
      <TransferAction copy={copy} cities={data.cities} now={now} />
    </article>
  )
}
