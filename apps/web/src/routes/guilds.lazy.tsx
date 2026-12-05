import { createLazyFileRoute } from '@tanstack/react-router'

import { GuildsPage } from '#guild/page'

/** Guilds (slice 056): the player's guild, the eight guilds of the faction and the board. */
export const Route = createLazyFileRoute('/guilds')({
  component: GuildsPage,
})
