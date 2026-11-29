import {
  BUG_REPORT_CLIENT_ERROR_MESSAGE_MAX_LENGTH,
  BUG_REPORT_CLIENT_ERRORS_MAX,
  type ApiCallFailure,
  type BugReportClientError,
  type BugReportClientErrorKind,
} from '@eoneom/api-client'

/**
 * Client error ring buffer (slice 063 §2): the last 10 errors of the session — uncaught errors, unhandled rejections and
 * failed API calls with their `error_code` — each with its time and a message of at most 300 characters, stack
 * excluded. In memory only; started at app boot and attached to bug reports.
 */
let entries: BugReportClientError[] = []
let started = false

/** A stack trace starts at the first line « at … » (V8) or « name@file:line » (Firefox, Safari). */
const STACK_LINE = /^\s*(at\s|\S*@\S+:\d+)/

/** First lines of a message, without any stack trace, cut to 300 characters. */
export const stripStack = (message: string): string => {
  const lines = message.split('\n')
  const stack_at = lines.findIndex(line => STACK_LINE.test(line))
  const kept = (stack_at === -1 ? lines : lines.slice(0, stack_at)).join('\n').trim()
  return kept.length > BUG_REPORT_CLIENT_ERROR_MESSAGE_MAX_LENGTH ? kept.slice(0, BUG_REPORT_CLIENT_ERROR_MESSAGE_MAX_LENGTH) : kept
}

export const recordClientError = (kind: BugReportClientErrorKind, message: string, at: number = Date.now()): void => {
  const text = stripStack(message)
  if (!text) return
  entries = [ ...entries, { at, kind, message: text } ].slice(-BUG_REPORT_CLIENT_ERRORS_MAX)
}

/** `PUT /building/upgrade → building:not-enough-resources`; a call that did not complete keeps its message. */
export const recordApiFailure = (failure: ApiCallFailure): void => {
  const outcome = failure.error_code ?? failure.message ?? 'échec'
  recordClientError('api', `${failure.method} ${failure.path} → ${outcome}`)
}

/** A copy, oldest first. */
export const getClientErrors = (): BugReportClientError[] => entries.map(entry => ({ ...entry }))

const describeReason = (reason: unknown): string => {
  if (reason instanceof Error) return `${reason.name}: ${reason.message}`
  if (typeof reason === 'string') return reason
  try {
    return JSON.stringify(reason) ?? String(reason)
  } catch {
    return String(reason)
  }
}

const onError = (event: ErrorEvent) => {
  // Resource load errors (an image that failed) reach window listeners without a message: not client errors.
  if (!event.message && !event.error) return
  const message = event.error instanceof Error ? `${event.error.name}: ${event.error.message}` : event.message
  recordClientError('error', message)
}

const onRejection = (event: PromiseRejectionEvent) => {
  recordClientError('rejection', describeReason(event.reason))
}

/** Listens to uncaught errors and unhandled rejections once per page. */
export const startClientErrorBuffer = (target: Window = window): void => {
  if (started) return
  started = true
  target.addEventListener('error', onError)
  target.addEventListener('unhandledrejection', onRejection)
}

/** Tests only. */
export const resetClientErrorBuffer = (target: Window = window): void => {
  entries = []
  if (started) {
    target.removeEventListener('error', onError)
    target.removeEventListener('unhandledrejection', onRejection)
  }
  started = false
}
