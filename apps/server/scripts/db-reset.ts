/**
 * Development reset (slice 055 §10):
 *   yarn workspace @eoneom/server db:reset
 * Drops and recreates the database of `DATABASE_URL` (apps/server/.env, or the environment) after the operator types
 * its name; refused when `NODE_ENV=production`. The next boot migrates and generates a new world; players sign up
 * again (`ADMIN_PLAYER_NAMES` makes the admin again on signup).
 */
import '../src/load-env'
import { createInterface } from 'readline'
import { Client } from 'pg'

const DEFAULT_DATABASE_URL = 'postgres://eoneom:eoneom@localhost:5432/eoneom'

const ask = (question: string): Promise<string> => {
  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout,
  })
  return new Promise(resolve => prompt.question(question, answer => {
    prompt.close()
    resolve(answer.trim())
  }))
}

const quoteIdentifier = (name: string): string => `"${name.replace(/"/g, '""')}"`

const main = async (): Promise<void> => {
  if (process.env.NODE_ENV === 'production') {
    console.error('db:reset is refused when NODE_ENV=production.')
    process.exit(1)
  }
  const url = new URL(process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL)
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''))
  if (!database || database === 'postgres') {
    console.error(`Refusing to reset the database « ${database || '(none)'} ».`)
    process.exit(1)
  }
  console.log(`This drops the database « ${database} » on ${url.hostname}:${url.port || '5432'} and every game in it.`)
  const answer = await ask(`Type the database name to confirm: `)
  if (answer !== database) {
    console.log('Names differ: nothing was changed.')
    process.exit(1)
  }
  const maintenance = new URL(url.toString())
  maintenance.pathname = '/postgres'
  const client = new Client({ connectionString: maintenance.toString() })
  await client.connect()
  try {
    await client.query(`DROP DATABASE IF EXISTS ${quoteIdentifier(database)} WITH (FORCE)`)
    await client.query(`CREATE DATABASE ${quoteIdentifier(database)}`)
  } finally {
    await client.end()
  }
  console.log(`« ${database} » was recreated empty. The next server start migrates it and generates a new world.`)
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
