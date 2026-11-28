import { AppEvent, type GuildJobUpdatedEventPayload } from '@eoneom/api-client'

import { wsClient } from '#helpers/websocket'
import { queryClient } from '#helpers/query-client'
import { reportKeys } from '#communication/report/hooks'
import { invalidateGuild } from '#guild/hooks'
import { pushRadio } from '#ui/radio/store'
import { burstOnDock } from '#ui/shell/completion'

const STATUS_TOAST: Record<string, string> = {
  taken: 'Une de vos commandes de guilde a été prise',
  delivered: 'Commande de guilde livrée',
  expired: 'Une commande de guilde a expiré : dépôt remboursé',
}

/** Slice 056: boosts, jobs and boards refresh the guild page; a road refreshes the terrain. */
export function registerGuildWsListeners(): void {
  wsClient.on(AppEvent.GuildBoostChanged, () => invalidateGuild(queryClient))
  wsClient.on<GuildJobUpdatedEventPayload>(AppEvent.GuildJobUpdated, event => {
    invalidateGuild(queryClient)
    void queryClient.invalidateQueries({ queryKey: reportKeys.unreadCount })
    const text = STATUS_TOAST[event.status]
    if (text) pushRadio({ channel: 'guilde', text, link: { to: '/guilds' } })
    if (event.status === 'delivered') burstOnDock('guilds')
  })
  wsClient.on(AppEvent.GuildBoardUpdated, () => invalidateGuild(queryClient))
  wsClient.on(AppEvent.WorldRoadsUpdated, () => {
    void queryClient.invalidateQueries({ queryKey: [ 'world', 'terrain' ] })
  })
}
