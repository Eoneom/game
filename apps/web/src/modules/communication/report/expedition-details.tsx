import React from 'react'
import { Link } from '@tanstack/react-router'
import type { ReportExpeditionMetadata, ReportExpeditionRound } from '@eoneom/api-client'

import { Report } from '#types'
import { TroopTranslations } from '#troop/translations'
import { plural, ReportBuilder, ReportFact, ReportTone, ReportTroopList, sumCounts } from '#communication/report/layout'
import { STANCE_LABELS, dangerLabel } from '#expedition/translations'
import { CoordinatesLink } from '#ui/coordinates-link'
import { LinkifiedText } from '#ui/linkified-text'
import { ResourceList } from '#ui/resource/resource-list'
import { ReportMapSection } from '#communication/report/map-details'
import { formatInteger } from '#helpers/number'

type Amounts = { plastic: number; mushroom: number; plasma: number; water?: number }

const hasAny = (resources: Amounts): boolean => Object.values(resources).some(amount => (amount ?? 0) > 0)

const SKIRMISH_WINNER: Record<'attacker' | 'defender' | 'draw', string> = {
  attacker: 'Victoire de vos troupes',
  defender: 'Vos troupes ont été repoussées',
  draw: 'Combat indécis',
}

/** The guardian skirmish rounds (slice 049). */
const SkirmishTable: React.FC<{ rounds: ReportExpeditionRound[] }> = ({ rounds }) => (
  <table className="w-full border-collapse text-meta">
    <thead>
      <tr className="text-left text-caption uppercase tracking-wider text-label">
        <th scope="col" className="px-2 py-1 font-normal">Manche</th>
        <th scope="col" className="px-2 py-1 text-right font-normal">Attaque (vous / gardiens)</th>
        <th scope="col" className="px-2 py-1 text-right font-normal">Pertes (vous / gardiens)</th>
      </tr>
    </thead>
    <tbody>
      {rounds.map(round => (
        <tr key={round.round} className="border-t border-rust/30">
          <td className="px-2 py-1">{round.round}</td>
          <td className="px-2 py-1 text-right font-mono tabular-nums">{formatInteger(Math.round(round.attacker_attack_pool))} / {formatInteger(Math.round(round.defender_attack_pool))}</td>
          <td className="px-2 py-1 text-right font-mono tabular-nums">
            {round.attacker_losses.reduce((total, line) => total + line.count, 0)} / {round.defender_losses.reduce((total, line) => total + line.count, 0)}
          </td>
        </tr>
      ))}
    </tbody>
  </table>
)

/**
 * What an expedition brought back (slice 049): outcome, loot found and left behind, losses, recruits, fragments,
 * revealed site, skirmish. Shared by the report page and the expedition dialog.
 */
export const ExpeditionOutcome: React.FC<{ expedition: ReportExpeditionMetadata; carried: Amounts; foldSkirmish?: boolean }> = ({ expedition, carried, foldSkirmish = false }) => {

  return (
    <div className="space-y-3">
      <p className="m-0 text-body text-ink"><LinkifiedText text={expedition.outcome.text} /></p>
      {expedition.note && expedition.note !== expedition.outcome.text && <p className="m-0 text-meta text-label">{expedition.note}</p>}
      {hasAny(expedition.resources_found) && <p className="m-0 text-body text-amber-dim">Trouvé : <span className="text-ink"><ResourceList amounts={expedition.resources_found} /></span></p>}
      {hasAny(carried) && <p className="m-0 text-body text-amber-dim">Rapporté : <span className="text-ink"><ResourceList amounts={carried} /></span></p>}
      {hasAny(expedition.resources_left_behind) && <p className="m-0 text-body text-danger">Vos troupes ont dû laisser <ResourceList amounts={expedition.resources_left_behind} /> sur place.</p>}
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
          {expedition.skirmish.round_summaries.length > 0 && (foldSkirmish
            ? <details><summary className="cursor-pointer text-amber">Déroulé de l&apos;escarmouche</summary><SkirmishTable rounds={expedition.skirmish.round_summaries} /></details>
            : <SkirmishTable rounds={expedition.skirmish.round_summaries} />)}
        </div>
      )}
      {expedition.losses.length > 0 && (
        <div className="space-y-1">
          <h3 className="m-0 field-label">Pertes</h3>
          <ReportTroopList lines={expedition.losses} own label="Pertes" />
        </div>
      )}
      {expedition.recruits.length > 0 && (
        <div className="space-y-1">
          <h3 className="m-0 field-label">Recrues</h3>
          <ReportTroopList lines={expedition.recruits} own label="Recrues" />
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
          Nouvelle piste : <span className="text-ink">{expedition.revealed_site.name}</span> en <CoordinatesLink coordinates={expedition.revealed_site.coordinates} />.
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

/** `{résumé}` of an expedition Headline (slice 075 §3.5): the first that applies. */
const expeditionSummary = (report: Report, expedition: ReportExpeditionMetadata): string => {
  if (expedition.relic?.result === 'claimed') return 'relique exhumée'
  if (expedition.relic?.result === 'blocked') return 'relique trouvée, impossible à porter'
  if (expedition.fragments.length > 0) return `${plural(expedition.fragments.length, 'fragment', 'fragments')} trouvé${expedition.fragments.length > 1 ? 's' : ''}`
  if (hasAny(report.resources)) return 'butin rapporté'
  if (expedition.recruits.length > 0) return plural(sumCounts(expedition.recruits), 'recrue', 'recrues')
  if (expedition.skirmish?.winner === 'defender') return 'vos troupes ont été repoussées'
  if (expedition.losses.length > 0) return plural(sumCounts(expedition.losses), 'perte', 'pertes')
  return 'rien trouvé'
}

const expeditionTone = (report: Report, expedition: ReportExpeditionMetadata): ReportTone => {
  const lost = sumCounts(expedition.losses)
  const engaged = sumCounts(report.troops)
  if (expedition.skirmish?.winner === 'defender' || (engaged > 0 && lost >= engaged)) return 'failure'
  const gained = expedition.relic?.result === 'claimed' || expedition.fragments.length > 0 || hasAny(report.resources) || expedition.recruits.length > 0
  return gained ? 'success' : 'neutral'
}

/** `expedition` report (slice 049, 075 §3.5). */
export const expeditionView: ReportBuilder = report => {
  const expedition = report.expedition
  if (!expedition) return null
  const summary = expeditionSummary(report, expedition)
  const lost = sumCounts(expedition.losses)
  const facts: ReportFact[] = []
  if (expedition.choice) {
    facts.push({
      label: 'Choix',
      value: `${expedition.choice.label} (${STANCE_LABELS[expedition.choice.stance]}${expedition.choice.by === 'timeout' ? ', par défaut' : ''})`,
    })
  }
  if (hasAny(report.resources)) facts.push({ label: 'Rapporté', value: <ResourceList amounts={report.resources} /> })
  if (hasAny(expedition.resources_left_behind)) facts.push({ label: 'Laissé sur place', value: <ResourceList amounts={expedition.resources_left_behind} /> })
  if (lost > 0) facts.push({ label: 'Pertes', value: formatInteger(lost) })
  if (expedition.revealed_site) {
    facts.push({ label: 'Nouvelle piste', value: <>{expedition.revealed_site.name} <CoordinatesLink coordinates={expedition.revealed_site.coordinates} /></> })
  }
  const first_fragment = expedition.fragments[0]
  return {
    headline: expedition.site
      ? `Expédition — ${expedition.site.name} : ${summary}`
      : <>Trouvaille en <CoordinatesLink coordinates={report.destination} /> : {summary}</>,
    tone: expeditionTone(report, expedition),
    facts,
    actions: first_fragment ? [ { label: 'Voir dans le Journal', to: '/journal', search: { fragment: first_fragment.id } } ] : [],
    details: (
      <>
        {expedition.site && (
          <p><CoordinatesLink coordinates={expedition.site.coordinates} />{dangerLabel(expedition.site.tier) ? ` · ${dangerLabel(expedition.site.tier)}` : ''}</p>
        )}
        {expedition.event && (
          <div className="details-block space-y-1">
            <p className="m-0 text-heading text-amber">{expedition.event.title}</p>
            <p className="m-0 text-body text-amber-dim"><LinkifiedText text={expedition.event.text} /></p>
          </div>
        )}
        <ExpeditionOutcome expedition={expedition} carried={report.resources} foldSkirmish />
        {report.map && <ReportMapSection map={report.map} />}
      </>
    ),
  }
}
