import type { ArcId } from '@server-core/journal/constant/arc'
import type {
  JournalFragmentView,
  JournalView,
} from '@server-core/journal/view'
import { GenericResponse } from '../../response'

export type { ArcId }

/** The Journal read models live in the server core (slice 073). */
export type JournalDataResponse = JournalView

export type JournalResponse = GenericResponse<JournalDataResponse>

/** `POST /journal/opened` (slice 059): the opening page was shown. Idempotent. */
export interface JournalOpenedDataResponse {
  opened_at: number
}

export type JournalOpenedResponse = GenericResponse<JournalOpenedDataResponse>

export type JournalFragmentDataResponse = JournalFragmentView

export type JournalFragmentResponse = GenericResponse<JournalFragmentDataResponse>
