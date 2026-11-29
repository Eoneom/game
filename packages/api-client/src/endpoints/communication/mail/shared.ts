import { FactionCode } from '@server-core/faction/constant/code'

export interface CommunicationMailParticipant {
  id: string
  name: string
  faction_code: FactionCode
}

/** A Letter as listed (slice 032). */
export interface CommunicationMailItem {
  id: string
  subject: string
  /** `null` for a letter from the game itself (slice 063): shown as « L'équipe d'Eoneom », no reply, no report. */
  sender: CommunicationMailParticipant | null
  /** True for a letter from the game (slice 063). */
  from_game: boolean
  recipient: CommunicationMailParticipant
  sent_at: number
  /** Recipient read state; always `true` in the sent box (no read receipts). */
  was_read: boolean
  in_reply_to: string | null
}
