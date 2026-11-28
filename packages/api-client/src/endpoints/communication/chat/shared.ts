import { FactionCode } from '@server-core/faction/constant/code'

export interface CommunicationChatMessage {
  id: string
  /** `system` = world event announcement (slice 053), with `author: null`; absent on older payloads = `player`. */
  kind?: 'player' | 'system'
  author: {
    id: string
    name: string
    faction_code: FactionCode
    /** Shown as `[TAG] Name` (slice 033). */
    alliance_tag: string | null
  } | null
  body: string
  created_at: number
}
