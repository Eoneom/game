import React from 'react'
import { Link } from '@tanstack/react-router'
import type { ReportExpeditionMetadata } from '@eoneom/api-client'

import { Report } from '#types'
import { TroopTranslations } from '#troop/translations'
import { troopImageSrc } from '#troop/image'
import { EntityThumb } from '#ui/entity-thumb'
import { LayoutDetailsContent } from '#ui/layout/details/content'
import { ReportTypeLabels } from '#communication/report/translations'
import { STANCE_LABELS, dangerLabel } from '#expedition/translations'

type Amounts = { plastic: number; mushroom: number; plasma: number; water?: number }

/** « (42, 57) » */
const at = ({ x, y }: { x: number; y: number }): string => `(${x}, ${y})`

const integer = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })

/** « 420 plastique, 80 eau pure »; empty when everything is 0. */
export const formatExpeditionResources = (resources: Amounts): string => [
  resources.plastic > 0 ? `${integer.format(resources.plastic)} plastique` : null,
  resources.mushroom > 0 ? `${integer.format(resources.mushroom)} champignon` : null,
  resources.plasma > 0 ? `${integer.format(resources.plasma)} plasma` : null,
  (resources.water ?? 0) > 0 ? `${integer.format(resources.water ?? 0)} eau pure` : null,
].filter(Boolean).join(', ')

const TroopLines: React.FC<{ lines: { code: keyof typeof TroopTranslations; count: number }[] }> = ({ lines }) => (
  <ul className="m-0 list-none space-y-1 p-0">
    {lines.map(line => (
      <li key={line.code} className="flex items-center gap-2 text-body">
        <EntityThumb src={troopImageSrc(line.code)} alt="" size="sm" />
        <span className="flex-1 text-amber-dim">{TroopTranslations[line.code].name}</span>
        <span className="font-mono tabular-nums text-ink">{line.count}</span>
      </li>
    ))}
  </ul>
)

const SKIRMISH_WINNER: Record<'attacker' | 'defender' | 'draw', string> = {
  attacker: 'Victoire de vos troupes',
  defender: 'Vos troupes ont été repoussées',
  draw: 'Combat indécis',
}

/**
 * What an expedition brought back (slice 049): outcome, loot found and left behind, losses, recruits, fragments,
 * revealed site, skirmish. Shared by the report page and the expedition dialog.
 */
export const ExpeditionOutcome: React.FC<{ expedition: ReportExpeditionMetadata; carried: Amounts }> = ({ expedition, carried }) => {
  const found = formatExpeditionResources(expedition.resources_found)
  const kept = formatExpeditionResources(carried)
  const left = formatExpeditionResources(expedition.resources_left_behind)
  return (
    <div className="space-y-3">
      <p className="m-0 text-body text-ink">{expedition.outcome.text}</p>
      {expedition.note && expedition.note !== expedition.outcome.text && <p className="m-0 text-meta text-label">{expedition.note}</p>}
      {found && <p className="m-0 text-body text-amber-dim">Trouvé : <span className="text-ink">{found}</span></p>}
      {kept && <p className="m-0 text-body text-amber-dim">Rapporté : <span className="text-ink">{kept}</span></p>}
      {left && <p className="m-0 text-body text-danger">Vos troupes ont dû laisser {left} sur place.</p>}
      {expedition.duplicate_fragments > 0 && (
        <p className="m-0 text-meta text-label">Ce document, vous le connaissez déjà : il est échangé contre de l&apos;eau pure.</p>
      )}
      {expedition.delay_minutes > 0 && (
        <p className="m-0 text-meta text-label">Vos troupes sont restées {expedition.delay_minutes} min de plus sur place.</p>
      )}
      {expedition.revealed_cells > 0 && (
        <p className="m-0 text-meta text-label">{expedition.revealed_cells} cases explorées autour du site.</p>
      )}
      {expedition.site_depleted && <p className="m-0 text-meta text-label">Le site est épuisé.</p>}
      {expedition.skirmish && (
        <div className="space-y-1">
          <h3 className="m-0 field-label">Escarmouche</h3>
          <p className="m-0 text-body text-ink">{SKIRMISH_WINNER[expedition.skirmish.winner]}</p>
          <p className="m-0 text-meta text-label">
            Gardiens : {expedition.skirmish.guardians.map(guardian => `${guardian.count} ${TroopTranslations[guardian.code].name}`).join(', ')}
          </p>
          {expedition.skirmish.round_summaries.length > 0 && (
            <table className="w-full border-collapse text-meta">
              <thead>
                <tr className="text-left text-caption uppercase tracking-wider text-label">
                  <th scope="col" className="px-2 py-1 font-normal">Manche</th>
                  <th scope="col" className="px-2 py-1 text-right font-normal">Attaque (vous / gardiens)</th>
                  <th scope="col" className="px-2 py-1 text-right font-normal">Pertes (vous / gardiens)</th>
                </tr>
              </thead>
              <tbody>
                {expedition.skirmish.round_summaries.map(round => (
                  <tr key={round.round} className="border-t border-rust/30">
                    <td className="px-2 py-1">{round.round}</td>
                    <td className="px-2 py-1 text-right font-mono tabular-nums">{Math.round(round.attacker_attack_pool)} / {Math.round(round.defender_attack_pool)}</td>
                    <td className="px-2 py-1 text-right font-mono tabular-nums">
                      {round.attacker_losses.reduce((total, line) => total + line.count, 0)} / {round.defender_losses.reduce((total, line) => total + line.count, 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      {expedition.losses.length > 0 && (
        <div className="space-y-1">
          <h3 className="m-0 field-label">Pertes</h3>
          <TroopLines lines={expedition.losses} />
        </div>
      )}
      {expedition.recruits.length > 0 && (
        <div className="space-y-1">
          <h3 className="m-0 field-label">Recrues</h3>
          <TroopLines lines={expedition.recruits} />
        </div>
      )}
      {expedition.fragments.length > 0 && (
        <div className="space-y-1">
          <h3 className="m-0 field-label">Fragments</h3>
          <ul className="m-0 list-none space-y-1 p-0">
            {expedition.fragments.map(fragment => (
              <li key={fragment.id} className="text-body">
                <Link to="/journal" search={{ fragment: fragment.id }} className="text-amber">« {fragment.title} »</Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {expedition.revealed_site && (
        <p className="m-0 text-body text-amber-dim">
          Nouvelle piste : <span className="text-ink">{expedition.revealed_site.name}</span> en {at(expedition.revealed_site.coordinates)}.
        </p>
      )}
      {expedition.relic && (
        <p className="m-0 text-body text-amber-dim">
          {expedition.relic.result === 'claimed'
            ? `Relique exhumée : ${expedition.relic.name}.`
            : expedition.relic.result === 'blocked'
              ? `${expedition.relic.name} reste dans le sol : vous ne pouvez pas la porter.`
              : 'Quelqu\'un est passé avant vous. Il ne reste que l\'empreinte.'}
        </p>
      )}
    </div>
  )
}

/** `expedition` report (slice 049). */
export const ExpeditionReportDetails: React.FC<{ report: Report; expedition: ReportExpeditionMetadata }> = ({ report, expedition }) => (
  <LayoutDetailsContent>
    <h1>{ReportTypeLabels[report.type]}{expedition.site ? ` — ${expedition.site.name}` : ''}</h1>
    <h2 className="details-section">
      {expedition.site
        ? [ at(expedition.site.coordinates), dangerLabel(expedition.site.tier) ].filter(Boolean).join(' · ')
        : `Case ${at(report.destination)}`}
    </h2>
    {expedition.event && (
      <div className="details-block space-y-1">
        <p className="m-0 text-heading text-amber">{expedition.event.title}</p>
        <p className="m-0 text-body text-amber-dim">{expedition.event.text}</p>
      </div>
    )}
    {expedition.choice && (
      <p className="details-meta">
        Choix : {expedition.choice.label} ({STANCE_LABELS[expedition.choice.stance]}{expedition.choice.by === 'timeout' ? ', par défaut' : ''})
      </p>
    )}
    <ExpeditionOutcome expedition={expedition} carried={report.resources} />
  </LayoutDetailsContent>
)
