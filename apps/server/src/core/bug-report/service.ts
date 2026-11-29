import {
  BUG_REPORT_CLIENT_ERROR_MESSAGE_MAX_LENGTH,
  BUG_REPORT_CLIENT_ERRORS_MAX,
  BUG_REPORT_CONTEXT_MAX_BYTES,
  BUG_REPORT_DESCRIPTION_MAX_LENGTH,
  BUG_REPORT_DESCRIPTION_MIN_LENGTH,
  BUG_REPORT_FIRST_LINE_MAX_LENGTH,
  BUG_REPORT_LETTER_EXCERPT_LENGTH,
  BUG_REPORT_NOTE_MAX_LENGTH,
  BUG_REPORT_SERVER_CONTEXT_RESERVE_BYTES,
  GAME_LETTER_SENDER_NAME
} from '#core/bug-report/constant'
import { BugReportError } from '#core/bug-report/error'
import {
  BUG_REPORT_OUTCOME_LABELS,
  BUG_REPORT_OUTCOME_SENTENCES,
  BugReportClientError,
  BugReportClientErrorKind,
  BugReportOutcome,
  BugReportServerContext,
  BugReportStoredContext,
  BugReportViewport,
  isBugReportOutcome
} from '#core/bug-report/value'

const PAGE_MAX_LENGTH = 500
const BUILD_ID_MAX_LENGTH = 100
const USER_AGENT_MAX_LENGTH = 500
const LANGUAGE_MAX_LENGTH = 35
/** Strings of the extra (unknown) top-level fields. */
const EXTRA_STRING_MAX_LENGTH = 1000
/** Query parameters dropped from the reported page, whatever the client sent. */
const SECRET_PARAM = /token|password|secret|auth|key|session/i
const CLIENT_ERROR_KINDS: readonly BugReportClientErrorKind[] = [
  'error',
  'rejection',
  'api',
]
const CLIENT_KNOWN_FIELDS = [
  'page',
  'build_id',
  'user_agent',
  'viewport',
  'language',
  'client_errors',
  'occurred_at',
] as const
/** Keys the server owns: a client cannot write them. */
const SERVER_FIELDS = [
  'server',
  'truncated',
]

const encoder = new TextEncoder()

/** UTF-8 size of the JSON of a value. */
export const jsonByteLength = (value: unknown): number => encoder.encode(JSON.stringify(value)).length

const cut = (value: string, max: number): string => (value.length > max ? value.slice(0, max) : value)

const isPlainObject = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
)

const finiteNumber = (value: unknown): number | null => (
  typeof value === 'number' && Number.isFinite(value) ? value : null
)

/** A stack trace starts at the first line « at … » (V8) or « name@file:line » (Firefox, Safari). */
const STACK_LINE = /^\s*(at\s|\S*@\S+:\d+)/

/** First lines of a message, without any stack trace, cut to 300 characters. */
export const stripStack = (message: string): string => {
  const lines = message.split('\n')
  const stack_at = lines.findIndex(line => STACK_LINE.test(line))
  const kept = (stack_at === -1 ? lines : lines.slice(0, stack_at)).join('\n').trim()
  return cut(kept, BUG_REPORT_CLIENT_ERROR_MESSAGE_MAX_LENGTH)
}

/** Path and search params, without secrets: parameters named like a token or a password are dropped. */
export const sanitizePage = (page: string): string => {
  const hash_at = page.indexOf('#')
  const without_hash = hash_at === -1 ? page : page.slice(0, hash_at)
  const query_at = without_hash.indexOf('?')
  if (query_at === -1) {
    return cut(without_hash, PAGE_MAX_LENGTH)
  }
  const path = without_hash.slice(0, query_at)
  const params = new URLSearchParams(without_hash.slice(query_at + 1))
  const kept = new URLSearchParams()
  params.forEach((value, key) => {
    if (!SECRET_PARAM.test(key)) {
      kept.append(key, value)
    }
  })
  const query = kept.toString()
  return cut(query ? `${path}?${query}` : path, PAGE_MAX_LENGTH)
}

const sanitizeViewport = (value: unknown): BugReportViewport | null => {
  if (!isPlainObject(value)) {
    return null
  }
  const width = finiteNumber(value.width)
  const height = finiteNumber(value.height)
  const pixel_ratio = finiteNumber(value.pixel_ratio)
  if (width === null || height === null) {
    return null
  }
  return {
    width,
    height,
    pixel_ratio: pixel_ratio ?? 1,
  }
}

const sanitizeClientErrors = (value: unknown): BugReportClientError[] => {
  if (!Array.isArray(value)) {
    return []
  }
  return value
    .filter(isPlainObject)
    .map(entry => ({
      at: finiteNumber(entry.at) ?? 0,
      kind: CLIENT_ERROR_KINDS.includes(entry.kind as BugReportClientErrorKind) ? entry.kind as BugReportClientErrorKind : 'error',
      message: stripStack(typeof entry.message === 'string' ? entry.message : String(entry.message ?? '')),
    }))
    .slice(-BUG_REPORT_CLIENT_ERRORS_MAX)
}

/** Unknown top-level fields: kept as sent, long strings cut. Dropped first when the cap is exceeded. */
const sanitizeExtra = (raw: Record<string, unknown>): Record<string, unknown> => {
  const extra: Record<string, unknown> = {}
  Object.entries(raw).forEach(([
    key,
    value
  ]) => {
    if ((CLIENT_KNOWN_FIELDS as readonly string[]).includes(key) || SERVER_FIELDS.includes(key)) {
      return
    }
    extra[cut(key, 100)] = typeof value === 'string' ? cut(value, EXTRA_STRING_MAX_LENGTH) : value
  })
  return extra
}

const firstLineOf = (value: string): string => value.split('\n').find(line => line.trim().length > 0)?.trim() ?? ''

export class BugReportService {
  /** Trimmed description, 10 to 2 000 characters. */
  static normalizeDescription(description: unknown): string {
    const value = typeof description === 'string' ? description.trim() : ''
    if (value.length < BUG_REPORT_DESCRIPTION_MIN_LENGTH) {
      throw new Error(BugReportError.DESCRIPTION_TOO_SHORT)
    }
    if (value.length > BUG_REPORT_DESCRIPTION_MAX_LENGTH) {
      throw new Error(BugReportError.DESCRIPTION_TOO_LONG)
    }
    return value
  }

  static assertOutcome(outcome: unknown): BugReportOutcome {
    if (!isBugReportOutcome(outcome)) {
      throw new Error(BugReportError.OUTCOME_INVALID)
    }
    return outcome
  }

  /** Optional operator note, trimmed; blank means none; at most 1 000 characters. */
  static normalizeNote(note: unknown): string | null {
    if (note === undefined || note === null) {
      return null
    }
    if (typeof note !== 'string') {
      throw new Error(BugReportError.NOTE_TOO_LONG)
    }
    const value = note.trim()
    if (value.length > BUG_REPORT_NOTE_MAX_LENGTH) {
      throw new Error(BugReportError.NOTE_TOO_LONG)
    }
    return value.length > 0 ? value : null
  }

  /**
   * The client context as stored: known fields coerced and cut, unknown fields kept while they fit, then the cap. Over
   * the cap (16 KB minus the server's reserve) the extra fields go first, then the oldest client errors, then the long
   * strings; `truncated: true` marks it. Never rejected.
   */
  static sanitizeClientContext(raw: unknown): BugReportStoredContext {
    const source = isPlainObject(raw) ? raw : {}
    const known: BugReportStoredContext = {
      page: sanitizePage(typeof source.page === 'string' ? source.page : ''),
      build_id: cut(typeof source.build_id === 'string' ? source.build_id : '', BUILD_ID_MAX_LENGTH),
      user_agent: cut(typeof source.user_agent === 'string' ? source.user_agent : '', USER_AGENT_MAX_LENGTH),
      viewport: sanitizeViewport(source.viewport),
      language: cut(typeof source.language === 'string' ? source.language : '', LANGUAGE_MAX_LENGTH),
      client_errors: sanitizeClientErrors(source.client_errors),
      occurred_at: finiteNumber(source.occurred_at),
    }
    const max = BUG_REPORT_CONTEXT_MAX_BYTES - BUG_REPORT_SERVER_CONTEXT_RESERVE_BYTES

    const full: BugReportStoredContext = {
      ...sanitizeExtra(source),
      ...known,
    }
    if (jsonByteLength(full) <= max) {
      return full
    }

    const truncated: BugReportStoredContext = {
      ...known,
      client_errors: [ ...(known.client_errors ?? []) ],
      truncated: true,
    }
    while (jsonByteLength(truncated) > max && (truncated.client_errors?.length ?? 0) > 0) {
      truncated.client_errors = truncated.client_errors?.slice(1)
    }
    if (jsonByteLength(truncated) > max) {
      truncated.user_agent = cut(truncated.user_agent ?? '', 100)
      truncated.page = cut(truncated.page ?? '', 100)
    }
    return truncated
  }

  /** The stored context: the client part (already capped) with the server's own fields. */
  static withServerContext(client: BugReportStoredContext, server: BugReportServerContext): BugReportStoredContext {
    const context: BugReportStoredContext = {
      ...client,
      server,
    }
    if (jsonByteLength(context) <= BUG_REPORT_CONTEXT_MAX_BYTES) {
      return context
    }
    return {
      ...client,
      server: {
        location: null,
        server_version: server.server_version ? cut(server.server_version, 100) : null,
      },
      truncated: true,
    }
  }

  /** `/city/<id>…` or `/outpost/<id>…` of the reported page, if any. */
  static locationOfPage(page: string): { kind: 'city' | 'outpost', id: string } | null {
    const match = /^\/(city|outpost)\/([0-9a-fA-F-]{36})(?:[/?#]|$)/.exec(page)
    if (!match) {
      return null
    }
    return {
      kind: match[1] as 'city' | 'outpost',
      id: match[2].toLowerCase(),
    }
  }

  /** First non-blank line of the description, for the admin list. */
  static firstLine(description: string): string {
    const line = firstLineOf(description)
    return line.length > BUG_REPORT_FIRST_LINE_MAX_LENGTH ? `${line.slice(0, BUG_REPORT_FIRST_LINE_MAX_LENGTH - 1)}…` : line
  }

  /** The letter sent to the player when the report is closed (slice 063 §5). */
  static buildClosingLetter({
    description,
    created_at,
    outcome,
    note
  }: {
    description: string
    created_at: number
    outcome: BugReportOutcome
    note: string | null
  }): { subject: string, body: string } {
    const label = BUG_REPORT_OUTCOME_LABELS[outcome]
    const date = new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'Europe/Paris',
      dateStyle: 'long',
    }).format(new Date(created_at))
    const excerpt = description.length > BUG_REPORT_LETTER_EXCERPT_LENGTH
      ? `${description.slice(0, BUG_REPORT_LETTER_EXCERPT_LENGTH)}…`
      : description
    const paragraphs = [
      'Bonjour,',
      `Merci pour votre rapport de bug du ${date} :`,
      `« ${excerpt} »`,
      `Issue : ${label}. ${BUG_REPORT_OUTCOME_SENTENCES[outcome]}`,
      ...(note ? [ `Note de l'équipe :\n${note}` ] : []),
      GAME_LETTER_SENDER_NAME,
    ]
    return {
      subject: `Votre rapport de bug : ${label}`,
      body: paragraphs.join('\n\n'),
    }
  }
}
