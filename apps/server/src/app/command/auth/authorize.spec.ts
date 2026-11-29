import type { MockInstance } from 'vitest'
import { authorizeAuth } from './authorize'
import { Factory } from '#adapter/factory'
import { Repository } from '#app/port/repository/generic'
import { AuthEntity } from '#core/auth/entity'
import { AuthError } from '#core/auth/error'
import {
  SESSION_ABSOLUTE_LIFETIME_MS, SESSION_IDLE_LIFETIME_MS
} from '#core/auth/constant'
import assert from 'assert'
import {
  hashToken, id
} from '#shared/identification'

describe('authorizeAuth', () => {
  const token = 'token_value'
  const created_at = 1_000_000_000_000
  const auth_id = id()
  const player_id = id()
  const auth = AuthEntity.create({
    id: auth_id,
    player_id,
    token_hash: hashToken(token),
    created_at,
    expires_at: created_at + SESSION_ABSOLUTE_LIFETIME_MS,
    last_action_at: created_at
  })

  let authGet: MockInstance
  let authUpdateOne: MockInstance
  let repository: Pick<Repository, 'auth'>

  beforeEach(() => {
    authGet = vi.fn().mockResolvedValue(auth)
    authUpdateOne = vi.fn().mockResolvedValue(undefined)

    repository = {
      auth: {
        getByTokenHash: authGet,
        updateOne: authUpdateOne
      } as unknown as Repository['auth']
    }

    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should reject when auth is not found', async () => {
    authGet.mockRejectedValue(new Error(AuthError.NOT_FOUND))

    await assert.rejects(
      () => authorizeAuth({
        token,
        action_at: created_at + 1
      }),
      new RegExp(AuthError.NOT_FOUND)
    )

    assert.strictEqual(authUpdateOne.mock.calls.length, 0)
  })

  it('looks the session up by token hash, updates the last action and returns player_id', async () => {
    const action_at = created_at + 120_000
    const result = await authorizeAuth({
      token,
      action_at
    })

    assert.deepStrictEqual(authGet.mock.calls[0][0], hashToken(token))
    assert.strictEqual(authUpdateOne.mock.calls.length, 1)
    const updated = authUpdateOne.mock.calls[0][0]
    assert.strictEqual(updated.last_action_at, action_at)
    assert.strictEqual(updated.id, auth.id)
    assert.strictEqual(updated.token_hash, auth.token_hash)
    assert.strictEqual(updated.expires_at, auth.expires_at)
    assert.strictEqual(result.player_id, auth.player_id)
  })

  it('stores the last action at most once a minute', async () => {
    await authorizeAuth({
      token,
      action_at: created_at + 30_000
    })

    assert.strictEqual(authUpdateOne.mock.calls.length, 0)
  })

  it('rejects a session idle for 7 days with auth:not-found', async () => {
    await assert.rejects(
      () => authorizeAuth({
        token,
        action_at: created_at + SESSION_IDLE_LIFETIME_MS
      }),
      new RegExp(AuthError.NOT_FOUND)
    )
    assert.strictEqual(authUpdateOne.mock.calls.length, 0)
  })

  it('rejects a session past its 30-day absolute expiry even when active', async () => {
    authGet.mockResolvedValue(auth.updateLastAction(created_at + SESSION_ABSOLUTE_LIFETIME_MS - 1000))

    await assert.rejects(
      () => authorizeAuth({
        token,
        action_at: created_at + SESSION_ABSOLUTE_LIFETIME_MS
      }),
      new RegExp(AuthError.NOT_FOUND)
    )
  })
})
