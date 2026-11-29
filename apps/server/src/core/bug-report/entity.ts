import { BaseEntity } from '#core/type/base/entity'
import { BugReportError } from '#core/bug-report/error'
import {
  BugReportOutcome,
  BugReportStatus,
  BugReportStoredContext
} from '#core/bug-report/value'

type BugReportEntityProps = BaseEntity & {
  player_id: string
  description: string
  context: BugReportStoredContext
  status: BugReportStatus
  outcome: BugReportOutcome | null
  note: string | null
  closed_by: string | null
  closed_at: number | null
  created_at: number
}

/** A Bug report: a player's description of a problem plus its technical context (slice 063). */
export class BugReportEntity extends BaseEntity {
  readonly player_id: string
  readonly description: string
  readonly context: BugReportStoredContext
  readonly status: BugReportStatus
  readonly outcome: BugReportOutcome | null
  readonly note: string | null
  /** Admin player who closed the report. */
  readonly closed_by: string | null
  readonly closed_at: number | null
  readonly created_at: number

  private constructor(props: BugReportEntityProps) {
    super({ id: props.id })

    this.player_id = props.player_id
    this.description = props.description
    this.context = props.context
    this.status = props.status
    this.outcome = props.outcome
    this.note = props.note
    this.closed_by = props.closed_by
    this.closed_at = props.closed_at
    this.created_at = props.created_at
  }

  static create(props: BugReportEntityProps): BugReportEntity {
    return new BugReportEntity(props)
  }

  close({
    outcome,
    note,
    closed_by,
    at
  }: {
    outcome: BugReportOutcome
    note: string | null
    closed_by: string
    at: number
  }): BugReportEntity {
    if (this.status === 'closed') {
      throw new Error(BugReportError.ALREADY_CLOSED)
    }
    return BugReportEntity.create({
      ...this,
      status: 'closed',
      outcome,
      note,
      closed_by,
      closed_at: at,
    })
  }

  /** Back to `open`: the outcome, note and closing admin are cleared (the letter already sent stays). */
  reopen(): BugReportEntity {
    if (this.status === 'open') {
      throw new Error(BugReportError.ALREADY_OPEN)
    }
    return BugReportEntity.create({
      ...this,
      status: 'open',
      outcome: null,
      note: null,
      closed_by: null,
      closed_at: null,
    })
  }
}
