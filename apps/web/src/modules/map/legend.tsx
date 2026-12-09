import React, { useState } from 'react'

import { PRIVATE_SITE_OUTLINE, RELATION_ORDER, RELATION_STYLES, SITE_COLOR, WRECKAGE_COLOR, movementLegend, relationGlyph } from '#map/helper'
import { FEATURE_LABELS, TERRAIN_LABELS, TERRAIN_LEGEND, UNKNOWN_COLOR, terrainColor } from '#map/relief'
import { FOG_COPY } from '#map/fog'
import { Feature, type WorldMarkerRelation } from '@eoneom/api-client'
import { TERRAIN_BIN_BOUNDS, TERRAIN_METRIC_LABELS, TERRAIN_RAMPS, terrainBinLabel } from '#map/overlays'
import { MapLayers } from '#map/search'
import { CLEARING_COLOR, CLEAR_SKY_COLOR, EVENT_POINT_COLOR, MIST_COLOR, RAIN_COLOR, STORM_COLOR, TRACK_COLOR, WIND_COLOR } from '#map/layers/events'
import { IMMUNITY_SHIELD_COLOR } from '#map/layers/markers'

const SEEN_KEY = 'eoneom.map.legend-seen'

/** Open on the first visit, closed by default afterwards (per browser). */
const readInitialOpen = (): boolean => {
  try {
    const seen = window.localStorage.getItem(SEEN_KEY) === '1'
    window.localStorage.setItem(SEEN_KEY, '1')
    return !seen
  } catch {
    return true
  }
}

const Swatch: React.FC<{ color: string; round?: boolean }> = ({ color, round }) => (
  <span
    aria-hidden
    className={round ? 'inline-block h-3.5 w-3.5 shrink-0 rounded-full border border-black/40' : 'inline-block h-3.5 w-3.5 shrink-0 border border-black/40'}
    style={{ background: color }}
  />
)

/** Relation marker with its glyph, as drawn on the map (accessibility pass: not colour alone). */
const RelationSwatch: React.FC<{ relation: WorldMarkerRelation }> = ({ relation }) => {
  const style = RELATION_STYLES[relation]
  const glyph = relationGlyph(relation, 8, 8, 3.6)
  return (
    <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" className="shrink-0" data-relation-glyph={relation}>
      <circle cx="8" cy="8" r="7" fill={style.fill} stroke={style.stroke} strokeWidth="1.5" />
      {glyph.lines.map(([ x1, y1, x2, y2 ], index) => (
        <line key={index} x1={x1} y1={y1} x2={x2} y2={y2} stroke={style.stroke} strokeWidth="1.8" strokeLinecap="round" />
      ))}
      {glyph.dot !== null ? <circle cx="8" cy="8" r={glyph.dot} fill={style.stroke} /> : null}
    </svg>
  )
}

/** A claimed cell (slice 065): the relation colour as a border over a light tint. */
const TerritorySwatch: React.FC<{ color: string }> = ({ color }) => (
  <span aria-hidden className="inline-block h-3.5 w-3.5 shrink-0 border-2" style={{ borderColor: color, background: `color-mix(in srgb, ${color} 20%, transparent)` }} />
)

/** « Territoire » per relation, legend order. */
const TERRITORY_LEGEND_LABELS: Record<WorldMarkerRelation, string> = {
  mine: 'Votre territoire',
  ally: 'Territoire allié',
  faction: 'Territoire de votre faction',
  enemy: 'Territoire ennemi',
  system: 'Territoire du système',
}

/** Lines and marks of the terrain layer (slice 055). */
const FEATURE_LEGEND: { feature: Feature; color: string; dash?: string; mark?: boolean }[] = [
  { feature: Feature.RIVER, color: '#4f8fc0' },
  { feature: Feature.DRY_RIVERBED, color: 'rgba(176, 146, 108, 0.9)', dash: '4 3' },
  { feature: Feature.ROAD, color: '#d8c497' },
  { feature: Feature.BRIDGE, color: '#f2e6cc', mark: true },
  { feature: Feature.DAM, color: '#f2e6cc', mark: true },
]

interface Props {
  layers: MapLayers
}

/** HTML legend of the map (slice 044): relations, terrain, movements and the active overlay scale. */
export const MapLegend: React.FC<Props> = ({ layers }) => {
  const [ open, setOpen ] = useState(readInitialOpen)

  if (!open) {
    return (
      <button
        type="button"
        className="frame frame--compact px-3 py-1.5 text-meta text-amber hover:text-ink"
        aria-expanded={false}
        onClick={() => setOpen(true)}
      >
        Légende
      </button>
    )
  }

  return (
    <section aria-label="Légende" className="frame frame--compact min-h-0 w-72 shrink overflow-auto p-3 text-meta text-ink">
      <header className="mb-2 flex items-center justify-between">
        <h2 className="m-0 text-heading text-amber">Légende</h2>
        <button type="button" className="cursor-pointer text-meta text-label hover:text-amber" aria-expanded onClick={() => setOpen(false)}>
          Fermer
        </button>
      </header>
      <ul className="m-0 list-none space-y-1 p-0">
        {RELATION_ORDER.map(relation => (
          <li key={relation} className="flex items-center gap-2">
            <RelationSwatch relation={relation} />
            {RELATION_STYLES[relation].label}
          </li>
        ))}
      </ul>
      <p className="m-0 mt-1 text-caption text-label">Taille : niveau total des bâtiments. ◆ avant-poste, ◇ camp temporaire. Estompé, contour pointillé : vu autrefois.</p>
      <h3 className="m-0 mt-3 text-meta font-semibold text-label">Occupation</h3>
      <ul className="m-0 list-none space-y-1 p-0">
        <li className="flex items-center gap-2">
          <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" className="shrink-0" data-legend="occupation">
            <circle cx="7" cy="9" r="5.5" fill="none" stroke={RELATION_STYLES.enemy.fill} strokeWidth="2" />
            <line x1="11" y1="8" x2="11" y2="1" stroke={RELATION_STYLES.enemy.stroke} strokeWidth="1.2" />
            <path d="M11 1 L15 2.8 L11 4.6 Z" fill={RELATION_STYLES.enemy.fill} />
          </svg>
          Occupée : anneau et fanion aux couleurs de l&apos;occupant
        </li>
        <li className="flex items-center gap-2">
          <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" className="shrink-0" data-legend="immunity">
            <path d="M3 2 H13 V8 Q13 13 8 15 Q3 13 3 8 Z" fill={IMMUNITY_SHIELD_COLOR} stroke="#1f3d1c" strokeWidth="1" />
          </svg>
          En répit : aucune occupation pendant 24 h, pillages permis
        </li>
      </ul>
      <h3 className="m-0 mt-3 text-meta font-semibold text-label">Brouillard</h3>
      <ul className="m-0 list-none space-y-1 p-0">
        <li className="flex items-center gap-2"><Swatch color={UNKNOWN_COLOR} />{FOG_COPY.state.unknown} : jamais vu</li>
        <li className="flex items-center gap-2"><Swatch color="rgb(73, 70, 48)" />{FOG_COPY.state.mapped} : connu, hors de vue</li>
        <li className="flex items-center gap-2"><Swatch color={terrainColor(TERRAIN_LEGEND[4])} />{FOG_COPY.state.in_view} : autour de vos villes, avant-postes et éclaireurs</li>
        <li className="flex items-center gap-2"><span aria-hidden className="inline-block h-3.5 w-3.5 shrink-0 text-center leading-none">⚑</span>Troupes repérées ; œil : vos éclaireurs en reconnaissance</li>
      </ul>
      <h3 className="m-0 mt-3 text-meta font-semibold text-label">Sur le terrain</h3>
      <ul className="m-0 list-none space-y-1 p-0" aria-label="Halte · Embuscade · Interception">
        <li className="flex items-center gap-2"><span aria-hidden className="inline-block h-3.5 w-3.5 shrink-0 text-center leading-none">⚐</span>Halte : vos troupes tiennent la case</li>
        <li className="flex items-center gap-2"><span aria-hidden className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border-2 border-dashed border-amber" />Embuscade : anneau pointillé</li>
        <li className="flex items-center gap-2"><span aria-hidden className="inline-block h-3.5 w-3.5 shrink-0 text-center leading-none">⌖</span>Interception : vos troupes attendent leur cible</li>
      </ul>
      <h3 className="m-0 mt-3 text-meta font-semibold text-label">Terrain</h3>
      <ul className="m-0 grid list-none grid-cols-2 gap-x-2 gap-y-1 p-0">
        {TERRAIN_LEGEND.map(terrain => (
          <li key={terrain} className="flex items-center gap-2"><Swatch color={terrainColor(terrain)} />{TERRAIN_LABELS[terrain]}</li>
        ))}
      </ul>
      <p className="m-0 mt-1 text-caption text-label">Relief ombré : lumière du nord-ouest. Mer, lacs et sommets sont infranchissables.</p>
      <h3 className="m-0 mt-3 text-meta font-semibold text-label">Éléments</h3>
      <ul className="m-0 list-none space-y-1 p-0">
        {FEATURE_LEGEND.map(entry => (
          <li key={entry.feature} className="flex items-center gap-2">
            <svg aria-hidden width="28" height="8" className="shrink-0">
              {entry.mark
                ? <rect x="10" y="2" width="8" height="4" fill={entry.color} />
                : <line x1="1" y1="4" x2="27" y2="4" stroke={entry.color} strokeWidth="2" strokeDasharray={entry.dash} />}
            </svg>
            {FEATURE_LABELS[entry.feature]}
          </li>
        ))}
        <li className="text-caption text-label">{FEATURE_LABELS[Feature.UNDERGROUND]} : sous les ruines, visibles au survol</li>
      </ul>
      {layers.movements && (
        <>
          <h3 className="m-0 mt-3 text-meta font-semibold text-label">Mouvements</h3>
          <ul className="m-0 list-none space-y-1 p-0">
            {movementLegend.map(entry => (
              <li key={entry.key} className="flex items-center gap-2">
                <svg aria-hidden width="28" height="8" className="shrink-0">
                  <line x1="1" y1="4" x2="27" y2="4" stroke={entry.style.color} strokeWidth={entry.style.width} strokeDasharray={entry.style.dash.join(' ')} />
                </svg>
                {entry.label}
              </li>
            ))}
          </ul>
        </>
      )}
      {layers.terrain && (
        <>
          <h3 className="m-0 mt-3 text-meta font-semibold text-label">Bonus de terrain — {TERRAIN_METRIC_LABELS[layers.terrain]}</h3>
          <ul className="m-0 list-none space-y-1 p-0">
            {TERRAIN_RAMPS[layers.terrain].map((color, bin) => (
              <li key={color} className="flex items-center gap-2"><Swatch color={color} />{terrainBinLabel(bin)}</li>
            ))}
          </ul>
          <p className="m-0 mt-1 text-caption text-label">
            Cases cartographiées seulement (×{String(TERRAIN_BIN_BOUNDS[0]).replace('.', ',')} … ×{String(TERRAIN_BIN_BOUNDS[TERRAIN_BIN_BOUNDS.length - 1]).replace('.', ',')}); hachures : inconnue.
          </p>
        </>
      )}
      {layers.wreckage && (
        <>
          <h3 className="m-0 mt-3 text-meta font-semibold text-label">Épaves</h3>
          <ul className="m-0 list-none space-y-1 p-0">
            <li className="flex items-center gap-2"><Swatch color={WRECKAGE_COLOR} />Épaves connues</li>
            <li>Plein : vues il y a moins de 24 h ; estompé : plus anciennes</li>
          </ul>
        </>
      )}
      {layers.sites && (
        <>
          <h3 className="m-0 mt-3 text-meta font-semibold text-label">Sites d'intérêt</h3>
          <ul className="m-0 list-none space-y-1 p-0">
            <li className="flex items-center gap-2"><Swatch color={SITE_COLOR} />Bunker, convoi, tour, laboratoire, bosquet, dépôt, autel, source</li>
            <li className="flex items-center gap-2"><span aria-hidden className="inline-block h-3.5 w-3.5 shrink-0 border-2 border-double" style={{ borderColor: PRIVATE_SITE_OUTLINE, background: SITE_COLOR }} />✦ Piste ou site de fouille (vous seul)</li>
            <li>●○○ Danger · estompé : déjà fouillé</li>
          </ul>
        </>
      )}
      {layers.events && (
        <>
          <h3 className="m-0 mt-3 text-meta font-semibold text-label">Événements</h3>
          <ul className="m-0 list-none space-y-1 p-0">
            <li className="flex items-center gap-2"><span aria-hidden className="inline-block h-3.5 w-3.5 shrink-0 border-2" style={{ borderColor: STORM_COLOR, background: 'repeating-linear-gradient(45deg, rgba(255,106,85,0.35) 0 2px, transparent 2px 5px)' }} />Tempête radioactive</li>
            <li className="flex items-center gap-2"><Swatch color={MIST_COLOR} />Brume</li>
            <li className="flex items-center gap-2"><span aria-hidden className="inline-block h-3.5 w-3.5 shrink-0 border-2" style={{ borderColor: RAIN_COLOR, background: 'repeating-linear-gradient(115deg, rgba(127,179,224,0.45) 0 1px, transparent 1px 4px)' }} />Pluie fertile</li>
            <li className="flex items-center gap-2"><span aria-hidden className="inline-block h-3.5 w-3.5 shrink-0 border-2 border-dotted" style={{ borderColor: CLEAR_SKY_COLOR, background: 'rgba(242,209,122,0.25)' }} />Ciel dégagé</li>
            <li className="flex items-center gap-2"><span aria-hidden className="inline-block h-3.5 w-3.5 shrink-0 border-2" style={{ borderColor: WIND_COLOR, background: 'repeating-linear-gradient(0deg, rgba(216,232,220,0.5) 0 1px, transparent 1px 5px)' }} />Vent porteur</li>
            <li className="flex items-center gap-2"><span aria-hidden className="inline-block h-3.5 w-3.5 shrink-0 border-2 border-dashed" style={{ borderColor: CLEARING_COLOR }} />Trouée</li>
            <li className="flex items-center gap-2"><span aria-hidden className="inline-block h-0 w-3.5 shrink-0 border-t-2 border-dashed" style={{ borderColor: TRACK_COLOR }} />Trajectoire</li>
            <li className="flex items-center gap-2"><Swatch color={EVENT_POINT_COLOR} />◆ Caravane, convoi écrasé, Résurgence</li>
          </ul>
        </>
      )}
      {layers.territory && (
        <>
          <h3 className="m-0 mt-3 text-meta font-semibold text-label">Territoire</h3>
          <ul className="m-0 list-none space-y-1 p-0">
            {RELATION_ORDER.map(relation => (
              <li key={relation} className="flex items-center gap-2">
                <TerritorySwatch color={RELATION_STYLES[relation].fill} />
                {TERRITORY_LEGEND_LABELS[relation]}
              </li>
            ))}
          </ul>
          <p className="m-0 mt-1 text-caption text-label">Villes : 3 cases autour ; avant-postes permanents : 1 case. Les camps ne revendiquent rien.</p>
        </>
      )}
      {layers.targets && (
        <>
          <h3 className="m-0 mt-3 text-meta font-semibold text-label">Cibles et menaces</h3>
          <ul className="m-0 list-none space-y-1 p-0">
            <li>⊕ Cible (système, avant-poste ennemi)</li>
            <li className="text-danger">◌ Menace (ville ennemie)</li>
            <li>? Aucun rapport d'espionnage</li>
            <li>Âge du rapport : plein &lt; 6 h, estompé 6–24 h, contour &gt; 24 h</li>
          </ul>
        </>
      )}
    </section>
  )
}
