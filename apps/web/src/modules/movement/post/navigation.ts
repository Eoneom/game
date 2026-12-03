import { useCallback } from 'react'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import type { Coordinates } from '@eoneom/api-client'

type Search = Record<string, unknown>
type ShellNavigate = (options: { to: string, search: (previous: Search) => Search }) => void

/**
 * « Avancer vers… » (slice 064): centres the world on the reconnaissance and puts it in that mode (\`from=<post id>\`);
 * the cell menu then offers the move on every passable cell.
 */
export const useStartAdvance = () => {
  const navigate = useNavigate() as unknown as ShellNavigate
  const pathname = useRouterState({ select: state => state.location.pathname })
  return useCallback((post: { id: string, coordinates: Coordinates }) => {
    navigate({
      to: pathname,
      search: previous => ({ ...previous, x: post.coordinates.x, y: post.coordinates.y, from: post.id, detail: undefined }),
    })
  }, [ navigate, pathname ])
}
