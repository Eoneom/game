import { createFileRoute } from '@tanstack/react-router'

/**
 * The bare world (slice 057): no panel over the map, which the shell always draws. `?x=&y=&zoom=&layers=` are search
 * params of every route (root route); alliance links that pass `x` / `y` (slice 033) still centre the map.
 */
export const Route = createFileRoute('/city/$cityId/world/map')({
  component: () => null,
})
