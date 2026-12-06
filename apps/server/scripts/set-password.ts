/**
 * Operator command (slice 062):
 *   yarn workspace @eoneom/server admin:set-password <player_name>
 * Sets the password of an existing human player of the database of `DATABASE_URL` (apps/server/.env, or the
 * environment) and ends all their sessions. The password is typed twice without echo; it can also be piped on stdin
 * (first line). Run the server once after updating so migration 00036 adds the password column.
 */
import '../src/load-env'
import { wireServer } from '../src/wiring'
import { createInterface } from 'readline'
import { Factory } from '#app/factory'
import { setPlayerPassword } from '#command/auth/set-password'

/** Reads one line from the terminal without echoing it. */
const askHidden = (question: string): Promise<string> => {
  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true,
  })
  const writable = prompt as unknown as { _writeToOutput: (text: string) => void }
  let muted = false
  writable._writeToOutput = (text: string) => {
    if (!muted) {
      process.stdout.write(text)
    }
  }
  return new Promise(resolve => {
    prompt.question(question, answer => {
      prompt.close()
      process.stdout.write('\n')
      resolve(answer)
    })
    muted = true
  })
}

/** First line of a piped stdin. */
const readPipedLine = (): Promise<string> => new Promise((resolve, reject) => {
  let data = ''
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', chunk => {
    data += chunk
  })
  process.stdin.on('end', () => resolve(data.split(/\r?\n/)[0] ?? ''))
  process.stdin.on('error', reject)
})

const readPassword = async (): Promise<string> => {
  if (!process.stdin.isTTY) {
    return readPipedLine()
  }
  const password = await askHidden('New password: ')
  const confirmation = await askHidden('Type it again: ')
  if (password !== confirmation) {
    console.error('The two passwords differ: nothing was changed.')
    process.exit(1)
  }
  return password
}

const main = async (): Promise<void> => {
  wireServer()
  const player_name = process.argv[2]
  if (!player_name) {
    console.error('Usage: yarn workspace @eoneom/server admin:set-password <player_name>')
    process.exit(1)
  }
  const password = await readPassword()

  await Factory.getRepository().connect()
  try {
    const { revoked_session_count } = await setPlayerPassword({
      player_name,
      password
    })
    console.log(`Password of « ${player_name} » updated; ${revoked_session_count} session(s) ended.`)
    process.exit(0)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    if (message === 'player:not-found') {
      console.error(`No player named « ${player_name} ».`)
    } else if (message === 'player:system-controlled') {
      console.error(`« ${player_name} » is system-controlled: it never logs in.`)
    } else if (message === 'auth:password-too-short' || message === 'auth:password-too-long') {
      console.error('The password must have 8 to 128 characters.')
    } else if (message.includes('password_hash')) {
      console.error('The database has no password column yet: start the server once so it migrates, then retry.')
    } else {
      console.error(message)
    }
    process.exit(1)
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
