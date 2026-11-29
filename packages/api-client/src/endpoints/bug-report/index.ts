import { Fetcher } from '../../fetcher'
import {
  BugReportCreateRequest,
  BugReportCreateResponse,
} from './shared'

/** Bug reports from players (slice 063). */
export class BugReportEndpoint {
  private fetcher: Fetcher

  constructor({ fetcher }: { fetcher: Fetcher }) {
    this.fetcher = fetcher
  }

  create(token: string, body: BugReportCreateRequest): Promise<BugReportCreateResponse> {
    return this.fetcher.post('/bug-report', {
      token,
      body,
    })
  }
}
