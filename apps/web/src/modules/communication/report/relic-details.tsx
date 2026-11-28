import React from 'react'
import { Link } from '@tanstack/react-router'
import type { ReportBattleRelic, ReportRelicMetadata } from '@eoneom/api-client'

import { Report } from '#types'
import { EntityThumb } from '#ui/entity-thumb'
import { LayoutDetailsContent } from '#ui/layout/details/content'
import { ReportTypeLabels } from '#communication/report/translations'
import { relicImageSrc } from '#relic/image'
import { formatExpeditionResources } from '#communication/report/expedition-details'

type City = NonNullable<ReportRelicMetadata['city']>

const cityLabel = (city: City | null | undefined): string => city ? `${city.name} (${city.coordinates.x}, ${city.coordinates.y})` : 'une ville disparue'

const percent = (value: number): string => `${Math.round(value * 100)} %`

const DISPERSAL_REASON: Record<NonNullable<ReportRelicMetadata['reason']>, string> = {
  thief_cannot_hold: 'Le vainqueur ne pouvait pas la porter.',
  no_city_left: 'Plus aucune ville ne pouvait l\'accueillir.',
  rebuild_city_captured: 'La ville de la reconstitution est tombée : le travail est perdu.',
  admin: 'Décision des opérateurs.',
}

const REVEALED_BY: Record<NonNullable<ReportRelicMetadata['by']>, string> = {
  study: 'au terme d\'une étude',
  use: 'en l\'utilisant',
  trigger: 'en se déclenchant',
  world_effect: 'sous l\'effet d\'une autre relique',
  admin: 'par décision des opérateurs',
}

/** The sentence of a `relic` report, per `event` (slice 050). */
export const relicReportLines = (relic: ReportRelicMetadata): string[] => {
  const name = relic.relic.name
  switch (relic.event) {
  case 'rebuilt':
    return [ `${name} a été reconstituée à ${cityLabel(relic.city)}.` ]
  case 'excavated':
    return [ `${name} a été exhumée et rapportée à ${cityLabel(relic.city)}.` ]
  case 'stolen':
    return relic.theft?.role === 'thief'
      ? [ `Vos troupes ont emporté ${name} en prenant ${cityLabel(relic.city)}.`, `Risque de vol : ${percent(relic.theft.p_theft)} · tirage : ${percent(relic.theft.roll)}.` ]
      : [
        `${name} vous a été volée à la chute de ${cityLabel(relic.city)}.`,
        ...(relic.theft?.no_refuge ? [ 'Plus aucun refuge : aucune autre ville ne pouvait l\'accueillir.' ] : []),
        ...(relic.theft ? [ `Risque de vol : ${percent(relic.theft.p_theft)} · tirage : ${percent(relic.theft.roll)}.` ] : []),
      ]
  case 'evacuated':
    return [
      `${name} a été évacuée de ${cityLabel(relic.from_city)} vers ${cityLabel(relic.to_city)}.`,
      ...(relic.theft ? [ `Risque de vol : ${percent(relic.theft.p_theft)} · tirage : ${percent(relic.theft.roll)}.` ] : []),
    ]
  case 'dispersed':
    return [ `${name} s'est perdue dans les ruines.`, ...(relic.reason ? [ DISPERSAL_REASON[relic.reason] ] : []) ]
  case 'transferred':
    return [ `${name} est arrivée à ${cityLabel(relic.to_city)}, depuis ${cityLabel(relic.from_city)}.` ]
  case 'awakened':
    return [ `${name} s'est éveillée${relic.by ? ` ${REVEALED_BY[relic.by]}` : ''}.` ]
  case 'power_revealed':
    return [ `Un pouvoir de ${name} s'est révélé${relic.by ? ` ${REVEALED_BY[relic.by]}` : ''} : « ${relic.power?.name ?? '???'} ».` ]
  case 'world_effect': {
    const effects = relic.effects ?? {}
    const resources = effects.resources ? formatExpeditionResources({
      plastic: effects.resources.plastic ?? 0,
      mushroom: effects.resources.mushroom ?? 0,
      plasma: effects.resources.plasma ?? 0,
      water: effects.resources.water ?? 0,
    }) : ''
    return [
      `« ${relic.power?.name ?? '???'} » de ${name} a agi.`,
      ...((effects.revealed_cells ?? 0) > 0 ? [ `${effects.revealed_cells} cases révélées.` ] : []),
      ...((effects.sites_spawned ?? 0) > 0 ? [ `${effects.sites_spawned} site${(effects.sites_spawned ?? 0) > 1 ? 's' : ''} d'intérêt sont apparus non loin.` ] : []),
      ...((effects.copies_awakened ?? 0) > 0 ? [ `${effects.copies_awakened} relique${(effects.copies_awakened ?? 0) > 1 ? 's' : ''} en sommeil se sont éveillées quelque part.` ] : []),
      ...(resources ? [ `Versé dans la ville : ${resources}.` ] : []),
    ]
  }
  }
}

/** `relic` report (slice 050). */
export const RelicReportDetails: React.FC<{ report: Report, relic: ReportRelicMetadata }> = ({ report, relic }) => (
  <LayoutDetailsContent>
    <div className="flex gap-4">
      <EntityThumb src={relicImageSrc(relic.relic.code)} alt="" size="xl" />
      <div className="min-w-0 flex-1 space-y-2">
        <h1>{ReportTypeLabels[report.type]} — {relic.relic.name}</h1>
        <p className="details-meta">Exemplaire {relic.copy_index}/3</p>
        {relicReportLines(relic).map(line => <p key={line} className="m-0 text-body text-amber-dim">{line}</p>)}
        {relic.theft?.battle_report_id && (
          <Link to="/inbox/report" search={{ report_id: relic.theft.battle_report_id }} className="text-meta text-amber underline">
            Voir le rapport de bataille
          </Link>
        )}
        <Link to="/journal" search={{ tab: 'relics' }} className="block text-meta text-amber underline">Voir dans le Journal</Link>
      </div>
    </div>
  </LayoutDetailsContent>
)

const BATTLE_RESULT: Record<ReportBattleRelic['result'], string> = {
  stolen: 'volée',
  evacuated: 'évacuée',
  dispersed: 'perdue dans les ruines',
}

/** Battle report lines for the relics of a captured city: « Le Prisme Ostrel : volée (risque 57 %, tirage 31 %) ». */
export const battleRelicLines = (relics: ReportBattleRelic[] | undefined): string[] => (relics ?? []).map(line => line.p_theft > 0
  ? `${line.name} : ${BATTLE_RESULT[line.result]} (risque ${percent(line.p_theft)}, tirage ${percent(line.roll)})`
  : `${line.name} : ${BATTLE_RESULT[line.result]}`)
