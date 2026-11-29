import { Client } from '@eoneom/api-client'
import { apiBaseUrl } from '#helpers/server-url'

export const client = new Client({ base_url: apiBaseUrl() })
