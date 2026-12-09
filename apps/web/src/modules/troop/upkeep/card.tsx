import React from 'react'
import { Link } from '@tanstack/react-router'
import { BuildingCode, TechnologyCode, UPKEEP_SHORTAGE_GRACE_HOURS, type UpkeepView } from '@eoneom/api-client'

import { CoordinatesLink } from '#ui/coordinates-link'
import { EntityLink } from '#ui/entity-link'
import { GameTime } from '#ui/game-time'
import { formatUpkeepExact, formatUpkeepRate, formatUpkeepShare, upkeepStatusLabel } from '#troop/upkeep/format'
import { useUpkeep } from '#troop/upkeep/hooks'

/** The anchor the radio messages and the HUD badge open (slice 077 §7). */
const UPKEEP_CARD_ID = 'entretien'

const statusClass = (status: UpkeepView['status']): string =>
  status === 'fed' || status === 'free' ? 'text-amber-dim' : 'text-danger'

/** The status line, with the dates of the grace period, the Shortage and the first desertion (§3.1). */
const StatusLine: React.FC<{ view: UpkeepView }> = ({ view }) => (
  <p className={`m-0 text-body ${statusClass(view.status)}`}>
    {upkeepStatusLabel[view.status]}
    {view.status === 'free' ? <> Prélèvement à partir de <GameTime at={view.charge_from} />.</> : null}
    {view.status === 'deficit' && view.reserves_hours !== null
      ? ` Vos réserves tiendront encore ${Math.max(0, Math.floor(view.reserves_hours))} h.`
      : null}
    {view.status === 'shortage' && view.desertion_from !== null
      ? <> Premières désertions <GameTime at={view.desertion_from} /> ({UPKEEP_SHORTAGE_GRACE_HOURS} h de grâce).</>
      : null}
    {view.status === 'desertion' && view.desertion_rate_per_hour !== null
      ? ` Environ ${Math.round(view.desertion_rate_per_hour * 1000) / 10} % des unités stationnées désertent par heure.`
      : null}
  </p>
)

/**
 * « Entretien de l'armée » (slice 077 §9): total and share, the En ville / En campagne split, the reductions, each
 * city's share, the status and the levers.
 */
export const UpkeepCard: React.FC<{ cityId?: string }> = ({ cityId }) => {
  const { data: view } = useUpkeep()
  if (!view) return null

  return (
    <article id={UPKEEP_CARD_ID} className="surface-panel space-y-3 p-3" aria-labelledby={`${UPKEEP_CARD_ID}-title`}>
      <div>
        <h2 id={`${UPKEEP_CARD_ID}-title`} className="m-0 text-heading text-amber">Entretien de l&apos;armée</h2>
        <p className="m-0 mt-1 text-body text-amber-dim">
          Vos villes nourrissent vos troupes en champignons : <span className="font-mono text-amber" title={`${formatUpkeepExact(view.rate_per_hour)}/h`}>{formatUpkeepRate(view.rate_per_hour)}</span>
          {' · '}{formatUpkeepShare(view.share)}
        </p>
      </div>

      <StatusLine view={view} />

      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-meta">
        <dt className="text-label">En ville</dt>
        <dd className="m-0 font-mono text-amber-dim">{formatUpkeepRate(view.en_ville_per_hour)}</dd>
        <dt className="text-label">En campagne</dt>
        <dd className="m-0 font-mono text-amber-dim">{formatUpkeepRate(view.en_campagne_per_hour)}</dd>
        <dt className="text-label">Sans réduction</dt>
        <dd className="m-0 font-mono text-amber-dim">{formatUpkeepRate(view.raw_rate_per_hour)}</dd>
        <dt className="text-label">Production</dt>
        <dd className="m-0 font-mono text-amber-dim">+{formatUpkeepExact(view.mushroom_production_per_hour)}/h</dd>
      </dl>

      {view.cities.length > 0 ? (
        <section className="space-y-1" aria-label="Part de chaque ville">
          <h3 className="m-0 text-caption uppercase tracking-wider text-label">Part de chaque ville</h3>
          <ul className="m-0 list-none space-y-1 p-0 text-meta">
            {view.cities.map(city => (
              <li key={city.city_id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-amber-dim">
                  {city.name} <CoordinatesLink coordinates={city.coordinates} />
                  {city.refectory_level > 0 ? ` · Réfectoire niv. ${city.refectory_level}` : null}
                </span>
                <span className="font-mono text-amber-dim">{formatUpkeepRate(city.share_per_hour)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="space-y-1" aria-label="Réduire l'entretien">
        <h3 className="m-0 text-caption uppercase tracking-wider text-label">Réduire l&apos;entretien</h3>
        <ul className="m-0 list-disc space-y-0.5 pl-5 text-meta text-amber-dim">
          <li>
            <EntityLink kind="building" code={BuildingCode.REFECTORY} cityId={cityId} /> : troupes en ville
          </li>
          <li>
            <EntityLink kind="technology" code={TechnologyCode.RATIONING} cityId={cityId} /> (niv. {view.reductions.rationing_level}) : toutes les troupes
          </li>
          <li>
            <EntityLink kind="technology" code={TechnologyCode.FIELD_RATIONS} cityId={cityId} /> (niv. {view.reductions.field_rations_level}) : troupes en campagne
          </li>
          <li>
            <Link to="/exchange" className="text-amber underline">Bourse</Link> : acheter des champignons
          </li>
          <li>« Démobiliser » une unité depuis son détail : elle est perdue sans remboursement</li>
        </ul>
      </section>
    </article>
  )
}
