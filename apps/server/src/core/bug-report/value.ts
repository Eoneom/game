export const BUG_REPORT_STATUSES = [
  'open',
  'closed',
] as const

export type BugReportStatus = typeof BUG_REPORT_STATUSES[number]

export enum BugReportOutcome {
  FIXED = 'fixed',
  NOT_A_BUG = 'not_a_bug',
  DUPLICATE = 'duplicate',
  CANNOT_REPRODUCE = 'cannot_reproduce',
  WONT_FIX = 'wont_fix',
}

export const BUG_REPORT_OUTCOMES: readonly BugReportOutcome[] = Object.values(BugReportOutcome)

/** French label of each outcome (« Issue »), used by the letter and the operator console. */
export const BUG_REPORT_OUTCOME_LABELS: Record<BugReportOutcome, string> = {
  [BugReportOutcome.FIXED]: 'Corrigé',
  [BugReportOutcome.NOT_A_BUG]: 'Pas un bug',
  [BugReportOutcome.DUPLICATE]: 'Déjà signalé',
  [BugReportOutcome.CANNOT_REPRODUCE]: 'Impossible à reproduire',
  [BugReportOutcome.WONT_FIX]: 'Ne sera pas corrigé',
}

/** One sentence per outcome in the letter to the player. */
export const BUG_REPORT_OUTCOME_SENTENCES: Record<BugReportOutcome, string> = {
  [BugReportOutcome.FIXED]: 'Le problème est corrigé dans la dernière version : rechargez le jeu si ce n\'est pas déjà fait.',
  [BugReportOutcome.NOT_A_BUG]: 'Après vérification, ce comportement est celui prévu par les règles du jeu.',
  [BugReportOutcome.DUPLICATE]: 'Ce problème nous avait déjà été signalé : il est suivi avec le rapport d\'origine.',
  [BugReportOutcome.CANNOT_REPRODUCE]: 'Nous n\'avons pas réussi à reproduire le problème. S\'il revient, envoyez un nouveau rapport avec le plus de détails possible.',
  [BugReportOutcome.WONT_FIX]: 'Nous avons décidé de ne pas modifier ce comportement pour le moment.',
}

export const isBugReportOutcome = (value: unknown): value is BugReportOutcome => (
  typeof value === 'string' && (BUG_REPORT_OUTCOMES as readonly string[]).includes(value)
)

/** One client error kept by the web client's ring buffer. */
export type BugReportClientErrorKind = 'error' | 'rejection' | 'api'

export interface BugReportClientError {
  at: number
  kind: BugReportClientErrorKind
  message: string
}

export interface BugReportViewport {
  width: number
  height: number
  pixel_ratio: number
}

/** What the web client attaches to a report (slice 063 §2). */
export interface BugReportClientContext {
  page: string
  build_id: string
  user_agent: string
  viewport: BugReportViewport | null
  language: string
  client_errors: BugReportClientError[]
  occurred_at: number | null
}

/** The current city or outpost of the page, when the page shows one of the reporter's locations. */
export type BugReportLocation =
  | { kind: 'city', id: string, name: string, coordinates: { x: number, y: number } | null }
  | { kind: 'outpost', id: string, type: string, coordinates: { x: number, y: number } | null }

/** What the server adds to the stored context. */
export interface BugReportServerContext {
  location: BugReportLocation | null
  server_version: string | null
}

/** Stored context: the client fields (unknown extra fields kept while the cap allows), `server`, and `truncated`. */
export type BugReportStoredContext = Partial<BugReportClientContext> & {
  server?: BugReportServerContext
  truncated?: boolean
  [key: string]: unknown
}
