import React from 'react'
import type { TroopPost } from '@eoneom/api-client'

import { Button } from '#ui/button'
import { ConfirmButton } from '#ui/confirm-button'
import { CoordinatesLink } from '#ui/coordinates-link'
import { TroopTranslations } from '#troop/translations'
import { terrainLabel } from '#map/relief'
import type { CellTerrain } from '#map/relief'

const HOUR_MS = 3_600_000
const MINUTE_MS = 60_000

/** « Rentre seule dans 17 h » / « dans 25 min » / « d'un instant à l'autre ». */
export const timeLeftLabel = (expires_at: number, now: number): string => {
  const left = expires_at - now
  if (left <= MINUTE_MS) return 'Rentre seule d\'un instant à l\'autre'
  if (left < HOUR_MS) return `Rentre seule dans ${Math.ceil(left / MINUTE_MS)} min`
  return `Rentre seule dans ${Math.floor(left / HOUR_MS)} h`
}

/** « 3 Éclaireurs, 1 Ombre ». */
const postTroopsLabel = (troops: TroopPost['troops']): string =>
  troops.map(troop => `${troop.count} ${TroopTranslations[troop.code].name}`).join(', ')

interface Props {
  post: TroopPost
  terrain: CellTerrain | undefined
  now: number
  pending: boolean
  onAdvance: () => void
  onReturn: () => void
  onExtend: () => void
}

/**
 * One reconnaissance (slice 064 §12): its cell and terrain, its troops, the site under it, the time left, and the three
 * orders. « Rentrer » ends the watch, hence the confirmation.
 */
export const ReconnaissanceRow: React.FC<Props> = ({ post, terrain, now, pending, onAdvance, onReturn, onExtend }) => (
  <li className="surface-panel-inset space-y-1 p-2">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <p className="m-0 text-body text-ink">
        <CoordinatesLink coordinates={post.coordinates} /> · {terrainLabel(terrain?.terrain)}
      </p>
      <p className="m-0 text-meta text-amber-dim">{timeLeftLabel(post.expires_at, now)}</p>
    </div>
    <p className="m-0 text-meta text-label">{postTroopsLabel(post.troops)}</p>
    {post.site && <p className="m-0 text-meta text-amber">Site sur la case : {post.site.name}</p>}
    <div className="flex flex-wrap gap-1 pt-1">
      <Button variant="primary" disabled={pending} onClick={onAdvance}>Avancer vers…</Button>
      <ConfirmButton disabled={pending} consequence="Vos éclaireurs quittent la case et rentrent à l'emplacement le plus proche." onConfirm={onReturn}>
        Rentrer
      </ConfirmButton>
      <Button variant="ghost" disabled={pending} onClick={onExtend}>Prolonger</Button>
    </div>
  </li>
)
