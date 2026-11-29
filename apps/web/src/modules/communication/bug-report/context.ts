import {
  BUG_REPORT_CONTEXT_MAX_BYTES,
  BUG_REPORT_SERVER_CONTEXT_RESERVE_BYTES,
  type BugReportClientContext,
} from '@eoneom/api-client'

import { getClientErrors } from '#communication/bug-report/error-buffer'

/** Query parameters never reported (none carries a secret today; this guards future ones). */
const SECRET_PARAM = /token|password|secret|auth|key|session/i

/** The web build id: the deployed commit (slice 062 « Nouvelle version disponible »), else `dev`. */
export const webBuildId = (): string => {
  const defined = typeof __EONEOM_BUILD_ID__ === 'string' ? __EONEOM_BUILD_ID__ : ''
  const from_env = (import.meta.env as Record<string, string | undefined>).VITE_BUILD_ID ?? ''
  return defined || from_env || 'dev'
}

/** Current path and search params, without a parameter named like a token or a password, and without the hash. */
export const currentPage = (location: Pick<Location, 'pathname' | 'search'> = window.location): string => {
  const params = new URLSearchParams(location.search)
  const kept = new URLSearchParams()
  params.forEach((value, key) => {
    if (!SECRET_PARAM.test(key)) kept.append(key, value)
  })
  const query = kept.toString()
  return query ? `${location.pathname}?${query}` : location.pathname
}

const byteLength = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length

/**
 * The technical context of a report (slice 063 §2), taken when the form opens. Over the cap the oldest errors are left
 * out, so the server never has to cut what the player saw in the preview.
 */
export const collectBugReportContext = (occurred_at: number = Date.now()): BugReportClientContext => {
  const context: BugReportClientContext = {
    page: currentPage(),
    build_id: webBuildId(),
    user_agent: navigator.userAgent,
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
      pixel_ratio: window.devicePixelRatio || 1,
    },
    language: navigator.language,
    client_errors: getClientErrors(),
    occurred_at,
  }
  const max = BUG_REPORT_CONTEXT_MAX_BYTES - BUG_REPORT_SERVER_CONTEXT_RESERVE_BYTES
  while (byteLength(context) > max && context.client_errors.length > 0) {
    context.client_errors = context.client_errors.slice(1)
  }
  return context
}
