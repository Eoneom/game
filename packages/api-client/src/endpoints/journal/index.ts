import { Fetcher } from '../../fetcher'
import { JournalFragmentResponse, JournalResponse } from './shared'

/** The Journal (slice 049). */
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
}
