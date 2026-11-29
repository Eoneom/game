import type { BugReportClientContext } from '@server-core/bug-report/value'
import { GenericResponse } from '../../response'

/** `POST /bug-report` (slice 063): the player's text and the technical context collected by the web client. */
export interface BugReportCreateRequest {
  description: string
  context: BugReportClientContext
}

export type BugReportCreateResponse = GenericResponse<{ id: string }>
