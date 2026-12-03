import React from 'react'
import type { Coordinates } from '@eoneom/api-client'

import { formatCoordinates } from '#helpers/coordinates'
import { IconCopy } from '#ui/icon/copy'
import { IconButton } from '#ui/icon-button'
import { radioError, radioInfo } from '#ui/radio/store'

/** Copies « (x, y) » to paste a cell in the chat or a letter, where it becomes a link again (slice 067 §3.6). */
const copyCoordinates = async (coordinates: Coordinates): Promise<void> => {
  try {
    await navigator.clipboard.writeText(formatCoordinates(coordinates))
    radioInfo('Coordonnées copiées.')
  } catch {
    radioError('Impossible de copier les coordonnées.', 'info')
  }
}

/** « Copier » icon button next to the cell detail title. */
export const CopyCoordinatesButton: React.FC<{ coordinates: Coordinates }> = ({ coordinates }) => (
  <IconButton
    label="Copier les coordonnées"
    className="inline-flex cursor-pointer items-center rounded-sm p-1 align-middle text-label hover:text-amber"
    onClick={() => { void copyCoordinates(coordinates) }}
  >
    <IconCopy />
  </IconButton>
)
