import {
  createHash, randomBytes
} from 'crypto'
import { v4 as uuidv4 } from 'uuid'

/** UUID string used as entity primary keys (Postgres). */
export const id = (): string => uuidv4()

/** Session token (slice 062): 256 random bits, base64url. Only its hash is stored. */
export const generateToken = (): string => randomBytes(32).toString('base64url')

/** SHA-256 of a session token, hex: the value stored in `auth.token_hash` and looked up on each request. */
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex')

const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Whether a client-supplied value can be an entity id (avoids Postgres uuid cast errors). */
export const isId = (value: unknown): value is string => typeof value === 'string' && ID_PATTERN.test(value)
