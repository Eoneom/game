import React from 'react'

import { useNow } from '#hook/now'
import { RelicCopyCard } from '#relic/copy-card'
import { useRelics } from '#relic/hooks'
import { RelicRebuildSection } from '#relic/rebuild'

/**
 * The relic panel of a city (slice 050): the Reliquaire level and its theft protection, the copies held, rebuilt or
 * travelling here, and the relics the viewer may rebuild in this city.
 */
export const RelicPanel: React.FC<{ cityId: string }> = ({ cityId }) => {
  const { data, isPending, isError } = useRelics()
  const now = useNow()
  if (isPending) return <p className="m-0 text-body text-label">Chargement…</p>
  if (isError || !data) return <p className="m-0 text-body text-danger">Impossible de charger les reliques.</p>
  const city = data.cities.find(candidate => candidate.id === cityId)
  if (!city) return null
  const copies = data.copies.filter(copy => copy.city.id === cityId)

  return (
    <section className="space-y-3" aria-label="Reliques de la ville">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rust/50 pb-2">
        <h2 className="m-0 text-heading uppercase tracking-wide text-amber">Reliquaire niv. {city.reliquary_level}</h2>
        <p className="m-0 text-meta text-label">
          Protection contre le vol : <span className="text-amber">−{Math.round(city.theft_protection * 100)} %</span>
          {' · '}Reliques portées : <span className="text-amber">{data.limits.held} / {data.limits.max}</span>
        </p>
      </header>
      {copies.length === 0 ? (
        <p className="m-0 text-meta text-amber-dim">Aucune relique dans cette ville.</p>
      ) : (
        copies.map(copy => <RelicCopyCard key={copy.id} copy={copy} data={data} now={now} />)
      )}
      <RelicRebuildSection data={data} city={city} />
    </section>
  )
}
