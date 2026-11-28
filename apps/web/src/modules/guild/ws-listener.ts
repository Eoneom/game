import { AppEvent, type GuildJobUpdatedEventPayload } from '@eoneom/api-client'
import { toast } from 'react-toastify'

import { wsClient } from '#helpers/websocket'
import { queryClient } from '#helpers/query-client'
import { reportKeys } from '#communication/report/hooks'
import { invalidateGuild } from '#guild/hooks'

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
    if (text) toast.info(text)
  })
  wsClient.on(AppEvent.GuildBoardUpdated, () => invalidateGuild(queryClient))
  wsClient.on(AppEvent.WorldRoadsUpdated, () => {
    void queryClient.invalidateQueries({ queryKey: [ 'world', 'terrain' ] })
  })
}
