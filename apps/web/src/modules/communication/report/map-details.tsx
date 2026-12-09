import React from 'react'

import { Report } from '#types'
import { CoordinatesLink } from '#ui/coordinates-link'
import { PlayerLink } from '#player/link'
import { FactionTranslations } from '#faction/translations'
import type { ReportBuilder } from '#communication/report/layout'

type ReportMap = NonNullable<Report['map']>

const plural = (count: number, one: string, many: string): string => `${count} ${count > 1 ? many : one}`

const settlementLabel = (kind: 'city' | 'outpost'): string => kind === 'city' ? 'une ville' : 'un avant-poste'

/** « 37 cases cartographiées » and the stay-or-return line of an explore (slice 064 §10). */
export const reportMapLines = (map: ReportMap): string[] => [
  map.cells_revealed > 0
    ? `${plural(map.cells_revealed, 'case cartographiée', 'cases cartographiées')} (${plural(map.path_cells, 'case', 'cases')} de trajet, rayon ${map.radius}).`
    : 'Rien de neuf : ces terres étaient déjà sur votre carte.',
  map.outcome === 'reconnaissance'
    ? 'Vos éclaireurs restent sur place en reconnaissance.'
    : 'Vos éclaireurs reprennent la route du retour.',
]

/** The map block of an `exploration` or `expedition` report: cells mapped, sites found, first contacts. */
export const ReportMapSection: React.FC<{ map: ReportMap }> = ({ map }) => (
  <>
    <h2 className="details-section">Carte</h2>
    {reportMapLines(map).map(line => <p key={line} className="details-meta">{line}</p>)}
    {map.sites_found.length > 0 && (
      <>
        <h2 className="details-section">Sites repérés</h2>
        <ul>
          {map.sites_found.map(site => (
            <li key={site.site_id}>{site.name} <CoordinatesLink coordinates={{ x: site.x, y: site.y }} /></li>
          ))}
        </ul>
      </>
    )}
    {map.contacts.length > 0 && (
      <>
        <h2 className="details-section">Premiers contacts</h2>
        <ul>
          {map.contacts.map(contact => (
            <li key={contact.player_id}>
              <PlayerLink id={contact.player_id} name={contact.name} /> ({FactionTranslations[contact.faction_code].name}) :{' '}
              {settlementLabel(contact.kind)} en <CoordinatesLink coordinates={{ x: contact.x, y: contact.y }} />
            </li>
          ))}
        </ul>
      </>
    )}
  </>
)

/** « Premier contact » (slice 064 §9, 075 §3.4): whose settlement was seen first, and where. */
export const contactView: ReportBuilder = report => {
  const contact = report.contact
  if (!contact) return null
  const who = contact.other_player_id
    ? <PlayerLink id={contact.other_player_id} name={contact.other_name} />
    : contact.other_name
  return {
    headline: <>Premier contact : {who} ({FactionTranslations[contact.faction_code].name})</>,
    tone: 'neutral',
    facts: [
      { label: 'Repéré', value: <>{settlementLabel(contact.kind)} en <CoordinatesLink coordinates={contact.coordinates} /></> },
    ],
    details: <p>Vous n&apos;êtes plus seuls sur ces terres.</p>,
  }
}
