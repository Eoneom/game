import {
  randomBytes, scrypt, timingSafeEqual
} from 'crypto'

/**
 * Password hashing (slice 062) with Node's built-in scrypt. The stored string holds everything needed to verify it:
 * `scrypt$<N>$<r>$<p>$<salt base64url>$<hash base64url>`, so the parameters can be raised later without a migration.
 */
const ALGORITHM = 'scrypt'
const COST = 16384
const BLOCK_SIZE = 8
const PARALLELISM = 1
const SALT_BYTES = 16
const KEY_BYTES = 64
/** 128 × N × r bytes are needed (16 MiB with the defaults); leave headroom for raised parameters. */
const MAX_MEMORY = 64 * 1024 * 1024

const derive = (password: string, salt: Buffer, {
  cost, block_size, parallelism, key_bytes
}: { cost: number, block_size: number, parallelism: number, key_bytes: number }): Promise<Buffer> => {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize('NFKC'), salt, key_bytes, {
      N: cost,
      r: block_size,
      p: parallelism,
      maxmem: MAX_MEMORY
    }, (err, key) => {
      if (err) {
        reject(err)
        return
      }
      resolve(key)
    })
  })
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES)
  const key = await derive(password, salt, {
    cost: COST,
    block_size: BLOCK_SIZE,
    parallelism: PARALLELISM,
    key_bytes: KEY_BYTES
  })
  return [
    ALGORITHM,
    COST,
    BLOCK_SIZE,
    PARALLELISM,
    salt.toString('base64url'),
    key.toString('base64url')
  ].join('$')
}

/** A malformed or foreign stored string never matches (and never throws). */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$')
  if (parts.length !== 6 || parts[0] !== ALGORITHM) {
    return false
  }
  const [
    , raw_cost,
    raw_block_size,
    raw_parallelism,
    raw_salt,
    raw_key 
  ] = parts
  const cost = Number(raw_cost)
  const block_size = Number(raw_block_size)
  const parallelism = Number(raw_parallelism)
  if (![
    cost,
    block_size,
    parallelism 
  ].every(value => Number.isInteger(value) && value > 0)) {
    return false
  }
  const salt = Buffer.from(raw_salt, 'base64url')
  const expected = Buffer.from(raw_key, 'base64url')
  if (salt.length === 0 || expected.length === 0) {
    return false
  }
  try {
    const key = await derive(password, salt, {
      cost,
      block_size,
      parallelism,
      key_bytes: expected.length
    })
    return timingSafeEqual(key, expected)
  } catch {
    return false
  }
}

/**
 * Hash checked when the player is unknown, system-controlled or without a password, so that every failed login costs
 * about the same time. Computed once, lazily, from a random password nobody knows.
 */
let dummy_hash: Promise<string> | null = null
export const dummyPasswordHash = (): Promise<string> => {
  if (!dummy_hash) {
    dummy_hash = hashPassword(randomBytes(32).toString('base64url'))
  }
  return dummy_hash
}
