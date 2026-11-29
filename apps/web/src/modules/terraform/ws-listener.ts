import { AppEvent, type TerraformEventPayload } from '@eoneom/api-client'

import { wsClient } from '#helpers/websocket'
import { queryClient } from '#helpers/query-client'
import { reportKeys } from '#communication/report/hooks'
import { invalidateTerraform } from '#terraform/hooks'
import { TerraformResourceLabels, formatTerraformBonus, formatTerraformCoefficient } from '#terraform/format'
import { pushRadio } from '#ui/radio/store'
import { formatDetail } from '#ui/shell/detail'

/** Radio message of an ended run (slice 060): CHANTIER when finished, ALERTE when a capture cancelled it. */
export const terraformFinishedRadio = (event: TerraformEventPayload): Parameters<typeof pushRadio>[0] => {
  const place = event.location.kind === 'city' ? 'la ville' : 'l’avant-poste'
  const resource = TerraformResourceLabels[event.resource]
  const link = event.report_id ? { to: '/inbox/report', search: { detail: formatDetail('report', event.report_id) } } : undefined
  if (event.outcome === 'cancelled') {
    return {
      channel: 'alerte',
      text: `Terraformation perdue : ${place} a été prise, ses travaux (${resource}) sont abandonnés`,
      action: link ? 'Voir le rapport' : undefined,
      link,
    }
  }
  return {
    channel: 'chantier',
    text: `Terraformation terminée : ${resource} ${formatTerraformBonus(event.gain)} (${formatTerraformCoefficient(event.coefficient)})`,
    action: link ? 'Voir le rapport' : undefined,
    link,
  }
}

/** Slice 060: a started or ended run refreshes the views, stocks and the map; an ended one goes on the radio. */
export function registerTerraformWsListeners(): void {
  wsClient.on<TerraformEventPayload>(AppEvent.TerraformStarted, () => {
    invalidateTerraform(queryClient)
  })
  wsClient.on<TerraformEventPayload>(AppEvent.TerraformFinished, event => {
    invalidateTerraform(queryClient)
    void queryClient.invalidateQueries({ queryKey: reportKeys.unreadCount })
    void queryClient.invalidateQueries({ queryKey: [ 'reports' ] })
    pushRadio(terraformFinishedRadio(event))
  })
}
