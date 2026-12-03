import React, { useCallback, useMemo } from 'react'
import { useNavigate, useRouterState } from '@tanstack/react-router'

import { useLocation } from '#location/context'
import { MapPage } from '#map/page'
import { MapSearch, validateMapSearch } from '#map/search'
import { validateDetail } from '#ui/shell/detail'

type ShellNavigate = (options: {
  to: string
  search: (previous: Record<string, unknown>) => Record<string, unknown>
  replace?: boolean
}) => void

/**
 * The world (slice 057): the 044 map, always behind the panels, acting from the current location. Its view lives in
 * the `x`, `y`, `zoom`, `layers` search params of every route, its selection in `detail`.
 */
export const World: React.FC = () => {
  const { cityId, outpostId } = useLocation()
  const navigate = useNavigate() as unknown as ShellNavigate
  const pathname = useRouterState({ select: state => state.location.pathname })
  const raw = useRouterState({ select: state => state.location.search as Record<string, unknown> })
  const { x, y, zoom, layers, from } = validateMapSearch(raw)
  const detail = validateDetail(raw.detail)
  const search = useMemo<MapSearch>(() => ({ x, y, zoom, layers, from }), [ x, y, zoom, layers, from ])

  const onSearchChange = useCallback((patch: Partial<MapSearch>) => {
    navigate({ to: pathname, search: previous => ({ ...previous, ...patch }), replace: true })
  }, [ navigate, pathname ])

  // Opening a detail adds a history entry (Back closes it); switching to another item replaces it.
  const onDetailChange = useCallback((next: string | undefined) => {
    navigate({ to: pathname, search: previous => ({ ...previous, detail: next }), replace: Boolean(next && detail) })
  }, [ navigate, pathname, detail ])

  const origin = cityId ? { kind: 'city' as const, id: cityId } : outpostId ? { kind: 'outpost' as const, id: outpostId } : null
  if (!origin) {
    return <div className="map-root absolute inset-0 flex items-center justify-center text-body text-label">Chargement de la carte…</div>
  }
  return <MapPage origin={origin} search={search} onSearchChange={onSearchChange} detail={detail} onDetailChange={onDetailChange} />
}
