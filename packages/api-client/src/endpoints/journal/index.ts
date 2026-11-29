import { Fetcher } from '../../fetcher'
import { JournalFragmentResponse, JournalOpenedResponse, JournalResponse } from './shared'

/** The Journal (slices 049, 059). */
export class JournalEndpoint {
  private fetcher: Fetcher

  constructor({ fetcher }: { fetcher: Fetcher }) {
    this.fetcher = fetcher
  }

  overview(token: string): Promise<JournalResponse> {
    return this.fetcher.get('/journal', { token })
  }

  /** Reads one owned fragment and marks it read. */
  fragment(token: string, fragment_id: string): Promise<JournalFragmentResponse> {
    return this.fetcher.get(`/journal/fragment/${encodeURIComponent(fragment_id)}`, { token })
  }

  /** Marks the opening page « Le carnet » as shown (slice 059). Idempotent. */
  opened(token: string): Promise<JournalOpenedResponse> {
    return this.fetcher.post('/journal/opened', { token })
  }
}
