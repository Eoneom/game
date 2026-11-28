import {
  AppEvent,
  type RelicAcquiredEventPayload,
  type RelicCopyCityEventPayload,
  type RelicLostEventPayload,
  type RelicWorldEffectEventPayload,
} from '@eoneom/api-client'

import { wsClient } from '#helpers/websocket'
import { queryClient } from '#helpers/query-client'
import { reportKeys } from '#communication/report/hooks'
import { invalidateRelicViews } from '#relic/hooks'
import { pushRadio } from '#ui/radio/store'
import { burstOnDock } from '#ui/shell/completion'

const ACQUIRED_TEXT: Record<RelicAcquiredEventPayload['via'], string> = {
  rebuild: 'Une relique a été reconstituée dans le Reliquaire.',
  excavation: 'Vos troupes ont exhumé une relique.',
  theft: 'Une relique a été prise dans la ville conquise.',
  admin: 'Une relique vous a été confiée.',
}

const LOST_TEXT: Record<RelicLostEventPayload['reason'], string> = {
  stolen: 'Une de vos reliques a été volée.',
  evacuated: 'Une de vos reliques a été évacuée vers une autre ville.',
  dispersed: 'Une de vos reliques s\'est perdue dans les ruines.',
}

/** Radio text of an acquisition (slice 050). */
export const relicAcquiredText = (event: RelicAcquiredEventPayload): string => ACQUIRED_TEXT[event.via]

/** Radio text of a loss (slice 050). */
export const relicLostText = (event: RelicLostEventPayload): string => LOST_TEXT[event.reason]

/** Slice 050: radio messages (slice 057) and cache refreshes for relics; the world effect line goes to every connected player. */
export function registerRelicWsListeners(): void {
  wsClient.on<RelicAcquiredEventPayload>(AppEvent.RelicAcquired, event => {
    invalidateRelicViews(queryClient)
    void queryClient.invalidateQueries({ queryKey: reportKeys.unreadCount })
    pushRadio({ id: `relic-acquired-${event.copy_id}`, channel: 'info', text: relicAcquiredText(event), link: { to: '/journal', search: { tab: 'relics' } } })
    burstOnDock('journal')
  })

  wsClient.on<RelicLostEventPayload>(AppEvent.RelicLost, event => {
    invalidateRelicViews(queryClient)
    void queryClient.invalidateQueries({ queryKey: reportKeys.unreadCount })
    pushRadio({ id: `relic-lost-${event.copy_id}`, channel: 'alerte', text: relicLostText(event), link: { to: '/journal', search: { tab: 'relics' } } })
  })

  for (const event of [
    AppEvent.RelicEffectStarted,
    AppEvent.RelicEffectEnded,
    AppEvent.RelicAwakened,
  ]) {
    wsClient.on(event, () => invalidateRelicViews(queryClient))
  }

  wsClient.on<RelicCopyCityEventPayload>(AppEvent.RelicRebuildFinished, () => {
    invalidateRelicViews(queryClient)
    void queryClient.invalidateQueries({ queryKey: reportKeys.unreadCount })
  })

  wsClient.on<RelicCopyCityEventPayload>(AppEvent.RelicStudyFinished, () => {
    invalidateRelicViews(queryClient)
    void queryClient.invalidateQueries({ queryKey: reportKeys.unreadCount })
    pushRadio({ channel: 'chantier', text: 'Une étude du Reliquaire est terminée.', link: { to: '/journal', search: { tab: 'relics' } } })
  })

  wsClient.on<RelicWorldEffectEventPayload>(AppEvent.RelicWorldEffect, event => {
    void queryClient.invalidateQueries({ queryKey: [ 'world', 'sites' ] })
    pushRadio({ channel: 'monde', text: event.message })
  })
}
