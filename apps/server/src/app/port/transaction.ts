/** The database transaction scope that `Factory.runInTransaction` and `Factory.afterCommit` use (slice 073 §5). */
export interface TransactionPort {
  /** Runs `fn` in one transaction; a call inside a running transaction joins it. */
  run<T>(fn: () => Promise<T>): Promise<T>
  /** Runs `fn` once the current transaction commits, in registration order; dropped on rollback; at once outside one. */
  afterCommit(fn: () => void): void
}
