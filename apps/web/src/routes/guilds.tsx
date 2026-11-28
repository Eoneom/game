import { createFileRoute } from '@tanstack/react-router'

import { GuildsPage } from '#guild/page'

/** Guilds (slice 056): the player's guild, the eight guilds of the faction and the board. */
export const Route = createFileRoute('/guilds')({
  component: GuildsPage,
})
