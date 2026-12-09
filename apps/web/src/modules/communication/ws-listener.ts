import { AppEvent, type BattleFinishedEventPayload, type MailReceivedEventPayload } from '@eoneom/api-client'

import { wsClient } from '#helpers/websocket'
import { queryClient } from '#helpers/query-client'
import { mailKeys } from '#communication/mail/hooks'
import { registerChatWsListeners } from '#communication/chat/ws-listener'
import { battleOutcome } from '@server-core/communication/report/outcome'
import { battleResultLabel } from '#communication/report/translations'
import { pushRadio } from '#ui/radio/store'
import { formatDetail } from '#ui/shell/detail'

let registered = false

export function registerCommunicationWsListeners(): void {
  if (registered) return
  registered = true

  // Slice 057: « RAPPORT » radio; a lost defense (own city or stationed troops beaten) is an « ALERTE ».
  wsClient.on<BattleFinishedEventPayload>(AppEvent.BattleFinished, (payload) => {
    if (!payload.report_id) return
    const lostDefense = battleOutcome(payload) === 'defeat' && payload.perspective !== 'attacker'
    pushRadio({
      id: `battle-report-${payload.report_id}`,
      channel: lostDefense ? 'alerte' : 'rapport',
      text: `Nouveau rapport de bataille — ${battleResultLabel(payload)}`,
      action: 'Voir le rapport',
      link: { to: '/inbox/report', search: { detail: formatDetail('report', payload.report_id) } },
    })
  })

  // Slice 032: a letter was delivered to us.
  wsClient.on<MailReceivedEventPayload>(AppEvent.MailReceived, ({ mail_id }) => {
    pushRadio({
      id: `mail-received-${mail_id}`,
      channel: 'info',
      text: 'Nouvelle lettre dans votre courrier',
      action: 'Lire',
      link: { to: '/inbox/mail', search: { detail: formatDetail('mail', mail_id) } },
    })
    queryClient.invalidateQueries({ queryKey: mailKeys.unreadCount })
    queryClient.invalidateQueries({ queryKey: [ 'mails', 'list' ] })
  })

  registerChatWsListeners()
}
