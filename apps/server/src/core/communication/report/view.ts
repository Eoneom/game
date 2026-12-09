/** What the report list returns (slice 075). Relative imports only: re-exported by the API client (slice 073). */
import type { ReportType } from '../value/report-type'
import type { Coordinates } from '../../world/value/coordinates'
import type { ReportOutcome } from './outcome'

/** One row of `GET /communication/report`. */
export interface ReportListItemView {
  id: string
  type: ReportType
  recorded_at: number
  was_read: boolean
  origin: Coordinates
  destination: Coordinates
  /** `battle` and `spy` rows: how it ended for the reader (« Victoire », « Échec »); `null` for every other row. */
  outcome: ReportOutcome | null
}
