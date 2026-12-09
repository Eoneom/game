import { Factory } from '#app/factory'
import { TROOP_UPKEEP_LETTER_BACKFILL_KEY } from '#app/port/repository/player-upkeep'
import {
  readUpkeep,
  upkeepStateOf,
} from '#app/service/upkeep'
import { runCommand } from '#command/run'
import { MailEntity } from '#core/communication/mail/entity'
import { AppEvent } from '#core/events'
import {
  UPKEEP_LETTER_SUBJECT,
  upkeepLetterBody,
} from '#core/troop/upkeep-letter'
import { id } from '#shared/identification'

/**
 * Boot data step (slice 077 §11), once (`data_backfill` key `troop_upkeep_letter`): a Letter from the game to every real
 * Player with a city or troops, giving the date the Upkeep starts, their own Upkeep and share, and the levers.
 */
export async function ensureTroopUpkeepLetter({ at }: { at: number }): Promise<{ sent: number, ran: boolean }> {
  return runCommand('troop:upkeep-letter', async () => {
    const repository = Factory.getRepository()
    const state = await repository.data_backfill.getForUpdate({ key: TROOP_UPKEEP_LETTER_BACKFILL_KEY })
    if (state?.done_at) {
      return {
        sent: 0,
        ran: false,
      }
    }
    const readings = await readUpkeep({ at })
    const players = await repository.player.listByIds([ ...readings.keys() ])
    const mails: MailEntity[] = []
    for (const player of players) {
      const reading = readings.get(player.id)
      if (player.system_controlled || !reading) {
        continue
      }
      const upkeep = await upkeepStateOf({
        player_id: player.id,
        at,
      })
      const mail = MailEntity.createFromGame({
        id: id(),
        recipient_id: player.id,
        subject: UPKEEP_LETTER_SUBJECT,
        body: upkeepLetterBody({
          charge_from: upkeep.charge_from,
          rate_per_hour: reading.rates.total,
          share: reading.production_per_hour > 0 ? reading.rates.total / reading.production_per_hour : null,
        }),
        sent_at: at,
      })
      await repository.mail.create(mail)
      mails.push(mail)
    }
    await repository.data_backfill.markDone({
      key: TROOP_UPKEEP_LETTER_BACKFILL_KEY,
      at,
    })
    Factory.afterCommit(() => {
      for (const mail of mails) {
        Factory.getEventBus().emit(AppEvent.MailReceived, {
          player_id: mail.recipient_id,
          mail_id: mail.id,
        })
      }
    })
    Factory.getLogger('app:command:troop').info('troop upkeep letter sent', { sent: mails.length })
    return {
      sent: mails.length,
      ran: true,
    }
  })
}
