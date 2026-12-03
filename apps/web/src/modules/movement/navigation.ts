import { useNavigate } from '@tanstack/react-router'
import { useOptionalLocation } from '#location/context'
import { readStoredLocation } from '#location/storage'

/** City or outpost the movements page and the send wizard act from (slice 045). */
export type MovementOrigin = { kind: 'city' | 'outpost'; id: string }

export const movementOriginOf = ({ cityId, outpostId }: { cityId?: string; outpostId?: string }): MovementOrigin =>
  cityId ? { kind: 'city', id: cityId } : { kind: 'outpost', id: outpostId ?? '' }

const locationPath = (origin: MovementOrigin): string => `/${origin.kind}/${origin.id}`

/** `/city/<id>/world/movement` or `/outpost/<id>/world/movement`. */
export const movementListPath = (origin: MovementOrigin): string => `${locationPath(origin)}/world/movement`

export const movementSendPath = (origin: MovementOrigin): string => `${movementListPath(origin)}/send`

/** The location the player acts from: the current page's, else the last one visited (slice 068 links). */
export const useActingOrigin = (): MovementOrigin | null => {
  const location = useOptionalLocation()
  if (location?.cityId) return { kind: 'city', id: location.cityId }
  if (location?.outpostId) return { kind: 'outpost', id: location.outpostId }
  const stored = readStoredLocation()
  return stored ? { kind: stored.kind, id: stored.id } : null
}

/** Search params of the wizard's slice 068 modes: « Modifier », from a post, « Intercepter ». */
export const redirectSearch = (movement_id: string): Record<string, string> => ({ redirect: movement_id })
export const postSendSearch = (post_id: string): Record<string, string> => ({ post: post_id })
export const interceptSearch = (target_movement_id: string): Record<string, string> => ({ action: 'intercept', target: target_movement_id })

type NavigateOptions = {
  to: string
  search?: Record<string, unknown>
  replace?: boolean
}

/** Router navigation by resolved path: the movement routes exist under both a city and an outpost. */
export const usePathNavigate = (): ((options: NavigateOptions) => void) => {
  const navigate = useNavigate() as unknown as (options: NavigateOptions) => void
  return navigate
}
