import React from 'react'
import type { RelicCatalogueEntry, RelicCityView, RelicDataResponse } from '@eoneom/api-client'

import { translateError } from '#helpers/error-translations'
import { formatCompactDuration } from '#helpers/transform'
import { Button } from '#ui/button'
import { useRebuildRelic } from '#relic/hooks'
import { RelicCost } from '#relic/cost'

/** Rebuild relics whose chain the viewer completed and does not hold, offered in a city panel (« Reconstituer »). */
export const rebuildableEntries = (data: RelicDataResponse): RelicCatalogueEntry[] => data.catalogue
  .filter(entry => entry.rebuild !== null && entry.chain.status === 'completed')
  .filter(entry => !data.copies.some(copy => copy.relic_code === entry.code))

const RebuildLine: React.FC<{ entry: RelicCatalogueEntry, city: RelicCityView, minLevel: number, busy: boolean }> = ({ entry, city, minLevel, busy }) => {
  const rebuild = useRebuildRelic()
  if (!entry.rebuild) return null
  const levelTooLow = city.reliquary_level < minLevel
  const reason = levelTooLow
    ? `Reliquaire niveau ${minLevel} requis`
    : busy
      ? 'Une reconstitution est déjà en cours ici'
      : entry.rebuild.blocked_reason ? translateError(entry.rebuild.blocked_reason) : null
  return (
    <li className="space-y-1 border-t border-rust/30 pt-2">
      <p className="m-0 text-body text-ink"><span className="text-amber">{entry.name}</span> — schéma complet</p>
      <p className="m-0 text-meta text-amber-dim">
        <RelicCost cost={entry.rebuild.cost} cityId={city.id} /> · {formatCompactDuration(entry.rebuild.duration_s)} · {entry.copies_available} exemplaire{entry.copies_available > 1 ? 's' : ''} restant{entry.copies_available > 1 ? 's' : ''}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          disabled={reason !== null || rebuild.isPending}
          onClick={() => rebuild.mutate({ city_id: city.id, relic_code: entry.code })}
        >
          Reconstituer
        </Button>
        {reason && <span className="text-meta text-label">{reason}</span>}
      </div>
    </li>
  )
}

/** « RECONSTITUER » block of a city panel. */
export const RelicRebuildSection: React.FC<{ data: RelicDataResponse, city: RelicCityView }> = ({ data, city }) => {
  const entries = rebuildableEntries(data)
  if (entries.length === 0) return null
  const busy = data.copies.some(copy => copy.state === 'reserved' && copy.city.id === city.id)
  return (
    <section className="space-y-2">
      <h3 className="m-0 text-meta uppercase tracking-wider text-label">Reconstituer</h3>
      <ul className="m-0 list-none space-y-2 p-0">
        {entries.map(entry => <RebuildLine key={entry.code} entry={entry} city={city} minLevel={data.rules.rebuild_level} busy={busy} />)}
      </ul>
    </section>
  )
}
