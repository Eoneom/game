import React, { useState } from 'react'

import { Button } from '#ui/button'
import { useShowOnMap } from '#ui/coordinates-link'
import { PASSAGE_GONE, SHOW_ON_MAP } from '#territory/format'
import { usePassageGone, useShowPassage } from '#territory/hooks'

/**
 * « Voir sur la carte » of a passage (slice 065 §4): asks the server for the movement's current cell and centres the
 * map there; disabled with « Ce mouvement a quitté votre territoire » once the server answers it is not visible.
 */
export const PassageShowOnMapButton: React.FC<{ movement_id: string }> = ({ movement_id }) => {
  const showOnMap = useShowOnMap()
  const show = useShowPassage(coordinates => showOnMap(coordinates, { centreOnly: true }))
  const gone = usePassageGone(movement_id)
  const [ pending, setPending ] = useState(false)

  if (gone) return <span className="text-caption text-label">{PASSAGE_GONE}</span>
  return (
    <Button
      variant="ghost"
      className="px-2 py-1"
      disabled={pending}
      onClick={() => {
        setPending(true)
        void show(movement_id).finally(() => setPending(false))
      }}
    >
      {SHOW_ON_MAP}
    </Button>
  )
}
