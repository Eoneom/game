import type { CellState, Coordinates, VisionSource } from '@eoneom/api-client'

import { formatSentAgo } from '#movement/send/recent-targets'

/** Copy of the fog of war (slice 064), in the game's voice. */
export const FOG_COPY = {
  state: {
    unknown: 'Inconnu',
    mapped: 'Cartographié',
    in_view: 'En vue',
  } satisfies Record<CellState, string>,
  unknownCell: 'Case inconnue',
  unknownHint: 'Personne n\'a encore vu ces terres. Envoyez des éclaireurs.',
  mappedHint: 'Terres connues, hors de vue : ce qui s\'y trouve date de la dernière observation.',
  inViewHint: 'Sous vos yeux.',
  notice: 'Le brouillard est tombé : seules les terres que vous avez vues restent sur votre carte. Envoyez vos éclaireurs.',
  sighted: 'Troupes repérées',
  reconnaissance: 'En reconnaissance',
  movementSighted: 'Mouvement repéré',
} as const

/** « vu il y a 3 j » next to a remembered settlement (a sighting, slice 064). */
export const seenLabel = (seen_at: number, now: number = Date.now()): string => `vu ${formatSentAgo(seen_at, now)}`

/** « Vu il y a 3 j : la situation a pu changer » in the cell menu of a remembered settlement. */
export const staleHint = (seen_at: number, now: number = Date.now()): string =>
  `Vu ${formatSentAgo(seen_at, now)} : la situation a pu changer`

const distance = (a: Coordinates, b: Coordinates): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/** A cell is En vue when a vision source of the viewer or an ally covers it (Manhattan discs, slice 064 §2). */
const isInVision = (sources: readonly VisionSource[] | undefined, coordinates: Coordinates): boolean =>
  !sources || sources.some(source => distance(source, coordinates) <= source.radius)

/** The three states of a cell for the viewer; without fog data (system players, loading) every cell is in view. */
export const stateOfCell = ({
  coordinates,
  known,
  sources,
}: {
  coordinates: Coordinates
  /** `undefined` while the map is loading: the cell is treated as known. */
  known: boolean | undefined
  sources: readonly VisionSource[] | undefined
}): CellState => {
  if (known === false) return 'unknown'
  return isInVision(sources, coordinates) ? 'in_view' : 'mapped'
}
