import { MovementAction, WorldMarkerRelation } from '@eoneom/api-client'

export const GRID_COLOR = 'rgba(20, 16, 12, 0.45)'

interface RelationStyle {
  fill: string
  stroke: string
  label: string
}

/** Marker colours by relation (040 palette hues), legend order. */
export const RELATION_STYLES: Record<WorldMarkerRelation, RelationStyle> = {
  mine: { fill: '#e8c547', stroke: '#7a5e12', label: 'Vos emplacements' },
  ally: { fill: '#7dcea0', stroke: '#2a6b47', label: 'Alliance' },
  faction: { fill: '#5ec4c0', stroke: '#1f6664', label: 'Même faction' },
  enemy: { fill: '#ff7a68', stroke: '#8a2418', label: 'Factions ennemies' },
  system: { fill: '#b79cf0', stroke: '#563f8c', label: 'Système' },
}

export const RELATION_ORDER: WorldMarkerRelation[] = [ 'mine', 'ally', 'faction', 'enemy', 'system' ]

/** Glyph drawn inside a settlement marker (accessibility pass, WCAG 1.4.1): the relation is not told by colour alone. */
export const RELATION_GLYPH_NAMES: Record<WorldMarkerRelation, string> = {
  mine: 'point',
  ally: 'plus',
  faction: 'trait',
  enemy: 'croix',
  system: 'carré',
}

/** Markers smaller than this radius (px) carry no glyph: the dots of the far zoom levels. */
export const RELATION_GLYPH_MIN_RADIUS = 7

export interface RelationGlyph {
  /** Segments [x1, y1, x2, y2] to stroke. */
  lines: [ number, number, number, number ][]
  /** Radius of a filled dot at the centre, or null. */
  dot: number | null
}

/** Geometry of the relation glyph centred on (x, y), half-size `s` (shared by the map canvas and the legend). */
export const relationGlyph = (relation: WorldMarkerRelation, x: number, y: number, s: number): RelationGlyph => {
  switch (relation) {
  case 'mine':
    return { lines: [], dot: s * 0.6 }
  case 'ally':
    return { lines: [ [ x - s, y, x + s, y ], [ x, y - s, x, y + s ] ], dot: null }
  case 'faction':
    return { lines: [ [ x - s, y, x + s, y ] ], dot: null }
  case 'enemy':
    return { lines: [ [ x - s, y - s, x + s, y + s ], [ x - s, y + s, x + s, y - s ] ], dot: null }
  case 'system': {
    const h = s * 0.75
    return { lines: [ [ x - h, y - h, x + h, y - h ], [ x + h, y - h, x + h, y + h ], [ x + h, y + h, x - h, y + h ], [ x - h, y + h, x - h, y - h ] ], dot: null }
  }
  }
}

/** Short relation names for the hover card and the drawer. */
export const RELATION_NAMES: Record<WorldMarkerRelation, string> = {
  mine: 'Vous',
  ally: 'Alliance',
  faction: 'Même faction',
  enemy: 'Faction ennemie',
  system: 'Système',
}

export const CURRENT_LOCATION_RING = '#e8c547'
export const SELECTION_COLOR = '#ffe27a'
export const HOVER_COLOR = 'rgba(255, 255, 255, 0.85)'
export const DANGER_COLOR = '#ff5a44'
/** Sites of interest (slice 049): ochre, distinct from the five relation colours. */
export const SITE_COLOR = '#c98a2e'
/** Private sites (traces, dig sites): gold double outline. */
export const PRIVATE_SITE_OUTLINE = '#f2d27a'

interface MovementStyle {
  color: string
  width: number
  dash: number[]
}

/** Arrow style per action; return trips use the `base` style. */
export const MOVEMENT_STYLES: Record<MovementAction, MovementStyle> = {
  [MovementAction.ATTACK]: { color: '#ff5a44', width: 2.5, dash: [] },
  [MovementAction.SPY]: { color: '#b79cf0', width: 2, dash: [ 2, 5 ] },
  [MovementAction.TRANSPORT]: { color: '#5ec8e6', width: 2.5, dash: [] },
  [MovementAction.REINFORCE]: { color: '#7dcea0', width: 2.5, dash: [] },
  [MovementAction.EXPLORE]: { color: '#d8d2c4', width: 2, dash: [ 2, 5 ] },
  [MovementAction.BASE]: { color: '#a59c8e', width: 2, dash: [ 8, 6 ] },
  [MovementAction.EXCHANGE]: { color: '#e8c547', width: 1.5, dash: [] },
  // « Récupérer » (slice 048): copper dotted arrow.
  [MovementAction.COLLECT]: { color: '#c97a3d', width: 2, dash: [ 2, 4 ] },
  [MovementAction.CARAVAN]: { color: '#7dcea0', width: 2, dash: [ 6, 3 ] },
  // « Soutenir » (slice 056): engineers and support teams.
  [MovementAction.SUPPORT]: { color: '#9fd3c7', width: 2, dash: [ 4, 3 ] },
  // « Aménagement » (slice 060): terraforming convoys, green like the restored land.
  [MovementAction.TERRAFORM]: { color: '#8fcf6a', width: 2.5, dash: [ 6, 2 ] },
  // Slice 068: interceptions and ambushes are attacks in the field.
  [MovementAction.INTERCEPT]: { color: '#ff8a3d', width: 2.5, dash: [ 10, 4 ] },
  [MovementAction.AMBUSH]: { color: '#ff8a3d', width: 2, dash: [ 3, 3 ] },
}

/** Green of the terraforming marks (slice 060). */
export const TERRAFORM_MARK_COLOR = '#8fcf6a'

/** Copper of the « Épaves » markers (slice 048). */
export const WRECKAGE_COLOR = '#c97a3d'

export const INCOMING_STYLE: MovementStyle = { color: '#ff3b2a', width: 4, dash: [] }

export const movementLegend: { key: string; label: string; style: MovementStyle }[] = [
  { key: 'attack', label: 'Attaque', style: MOVEMENT_STYLES[MovementAction.ATTACK] },
  { key: 'spy', label: 'Espionnage', style: MOVEMENT_STYLES[MovementAction.SPY] },
  { key: 'transport', label: 'Transport', style: MOVEMENT_STYLES[MovementAction.TRANSPORT] },
  { key: 'reinforce', label: 'Renfort', style: MOVEMENT_STYLES[MovementAction.REINFORCE] },
  { key: 'explore', label: 'Exploration', style: MOVEMENT_STYLES[MovementAction.EXPLORE] },
  { key: 'base', label: 'Base / retour', style: MOVEMENT_STYLES[MovementAction.BASE] },
  { key: 'exchange', label: 'Convoi de bourse', style: MOVEMENT_STYLES[MovementAction.EXCHANGE] },
  { key: 'collect', label: 'Récupération', style: MOVEMENT_STYLES[MovementAction.COLLECT] },
  { key: 'caravan', label: 'Vente à la caravane', style: MOVEMENT_STYLES[MovementAction.CARAVAN] },
  { key: 'support', label: 'Soutien', style: MOVEMENT_STYLES[MovementAction.SUPPORT] },
  { key: 'terraform', label: 'Aménagement', style: MOVEMENT_STYLES[MovementAction.TERRAFORM] },
  { key: 'intercept', label: 'Interception', style: MOVEMENT_STYLES[MovementAction.INTERCEPT] },
  { key: 'ambush', label: 'Embuscade', style: MOVEMENT_STYLES[MovementAction.AMBUSH] },
  { key: 'incoming', label: 'Attaque entrante', style: INCOMING_STYLE },
]

/** Canvas fonts: never below 12 px (040). */
const CANVAS_FONT_FAMILY = 'Oxanium, system-ui, sans-serif'
export const LABEL_FONT = `600 13px ${CANVAS_FONT_FAMILY}`
export const SMALL_FONT = `600 12px ${CANVAS_FONT_FAMILY}`
