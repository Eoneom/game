import type { MockInstance } from 'vitest'
import { loginAuth } from './login'
import { Factory } from '#adapter/factory'
import { Repository } from '#app/port/repository/generic'
import { AuthError } from '#core/auth/error'
import { PlayerEntity } from '#core/player/entity'
import { PlayerError } from '#core/player/error'
import { FactionCode } from '#core/faction/constant/code'
import { SESSION_ABSOLUTE_LIFETIME_MS } from '#core/auth/constant'
import assert from 'assert'
import {
  hashToken, id
} from '#shared/identification'
import { hashPassword } from '#shared/password'

describe('loginAuth', () => {
  const player_name = 'player_name'
  const password = 'correct horse battery'
  const player_id = id()
  const player = PlayerEntity.create({
    id: player_id,
    name: player_name,
    faction_code: FactionCode.THE_CONFEDERATION,
    system_controlled: false
  })
  let password_hash: string

  let getByName: MockInstance
  let getPasswordHash: MockInstance
  let authCreate: MockInstance
  let repository: Pick<Repository, 'player' | 'auth'>

  beforeAll(async () => {
    password_hash = await hashPassword(password)
  })

  beforeEach(() => {
    getByName = vi.fn().mockResolvedValue(player)
    getPasswordHash = vi.fn().mockResolvedValue(password_hash)
    authCreate = vi.fn().mockResolvedValue(undefined)

    repository = {
      player: {
        getByName,
        getPasswordHash
      } as unknown as Repository['player'],
      auth: { create: authCreate } as unknown as Repository['auth']
    }

    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('creates a session and returns its token, storing only the token hash', async () => {
    const result = await loginAuth({
      player_name,
      password
    })

    assert.strictEqual(getByName.mock.calls[0][0], player_name)
    assert.strictEqual(authCreate.mock.calls.length, 1)
    const created_auth = authCreate.mock.calls[0][0]
    assert.strictEqual(created_auth.player_id, player.id)
    assert.match(result.token, /^[A-Za-z0-9_-]{43}$/)
    assert.strictEqual(created_auth.token_hash, hashToken(result.token))
    assert.strictEqual('token' in created_auth, false)
    assert.strictEqual(created_auth.expires_at - created_auth.created_at, SESSION_ABSOLUTE_LIFETIME_MS)
  })

  it('rejects a wrong password with auth:invalid-credentials', async () => {
    await assert.rejects(
      () => loginAuth({
        player_name,
        password: 'wrong password'
      }),
      new RegExp(AuthError.INVALID_CREDENTIALS)
    )
    assert.strictEqual(authCreate.mock.calls.length, 0)
  })

  it('rejects an unknown name with the same error code', async () => {
    getByName.mockRejectedValue(new Error(PlayerError.NOT_FOUND))

    await assert.rejects(
      () => loginAuth({
        player_name,
        password
      }),
      new RegExp(AuthError.INVALID_CREDENTIALS)
    )
    assert.strictEqual(authCreate.mock.calls.length, 0)
  })

  it('rejects a player without password', async () => {
    getPasswordHash.mockResolvedValue(null)

    await assert.rejects(
      () => loginAuth({
        player_name,
        password
      }),
      new RegExp(AuthError.INVALID_CREDENTIALS)
    )
    assert.strictEqual(authCreate.mock.calls.length, 0)
  })

  it('rejects a system-controlled player without reading any hash', async () => {
    getByName.mockResolvedValue(PlayerEntity.create({
      id: player_id,
      name: player_name,
      faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
      system_controlled: true
    }))

    await assert.rejects(
      () => loginAuth({
        player_name,
        password
      }),
      new RegExp(AuthError.INVALID_CREDENTIALS)
    )
    assert.strictEqual(getPasswordHash.mock.calls.length, 0)
    assert.strictEqual(authCreate.mock.calls.length, 0)
  })

  it('lets unexpected repository errors through', async () => {
    getByName.mockRejectedValue(new Error('connection refused'))

    await assert.rejects(
      () => loginAuth({
        player_name,
        password
      }),
      /connection refused/
    )
  })
})
