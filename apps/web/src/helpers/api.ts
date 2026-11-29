import { Client } from '@eoneom/api-client'
import { apiBaseUrl } from '#helpers/server-url'
import { recordApiFailure } from '#communication/bug-report/error-buffer'

// Failed API calls go to the client error buffer attached to bug reports (slice 063).
export const client = new Client({ base_url: apiBaseUrl(), on_error: recordApiFailure })
