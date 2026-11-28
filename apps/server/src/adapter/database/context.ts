import { AsyncLocalStorage } from 'node:async_hooks'
import type { Kysely } from 'kysely'
import type { DB } from '#adapter/database/types'
import { createDatabase } from '#adapter/database/client'

export type DatabaseExecutor = Kysely<DB>

type AfterCommitCallback = () => void

/** The running transaction and the callbacks to run once it commits (slice 052 `afterCommit`). */
type TransactionScope = {
  trx: DatabaseExecutor
  after_commit: AfterCommitCallback[]
}

const storage = new AsyncLocalStorage<TransactionScope>()

let root_database: Kysely<DB> | null = null

export function getRootDatabase(): Kysely<DB> {
  if (!root_database) {
    root_database = createDatabase()
  }

  return root_database
}

export function setRootDatabase(db: Kysely<DB>): void {
  root_database = db
}

export function getDatabase(): DatabaseExecutor {
  return storage.getStore()?.trx ?? getRootDatabase()
}

/**
 * Runs `fn` after the current transaction commits, in registration order; dropped when it rolls back. Outside a
 * transaction it runs at once. A throwing callback does not stop the others (`Factory.afterCommit` logs it).
 */
export function afterCommit(fn: AfterCommitCallback): void {
  const scope = storage.getStore()
  if (!scope) {
    fn()
    return
  }
  scope.after_commit.push(fn)
}

/** Identity of the current transaction (one object per outermost transaction), `null` outside any. */
export function currentTransactionScope(): object | null {
  return storage.getStore() ?? null
}

export async function withTransaction<T>(fn: () => Promise<T>): Promise<T> {
  const existing = storage.getStore()
  if (existing) {
    return fn()
  }

  const after_commit: AfterCommitCallback[] = []
  const result = await getRootDatabase().transaction().execute(async (trx) => {
    return storage.run({
      trx,
      after_commit,
    }, () => fn())
  })

  for (const callback of after_commit) {
    try {
      callback()
    } catch {
      // Already committed: nothing to undo.
    }
  }

  return result
}
