import {
  adminClearGuildStrikes,
  adminResetGuildCooldown,
  adminResolveGuildJob,
} from '#app/command/guild/admin'
import { getAdminGuilds } from '#app/query/guild/admin'
import { GuildError } from '#core/guild/error'
import { PlayerError } from '#core/player/error'
import {
  SOME_ID,
  callHandler,
  errorMessage,
} from '#web/test-support/handler'
import {
  adminGuildClearStrikesHandler,
  adminGuildJobHandler,
  adminGuildResetCooldownHandler,
  adminGuildsListHandler,
} from './index'

vi.mock('#app/command/guild/admin')
vi.mock('#app/query/guild/admin')

const OK = {
  status: 'ok',
  data: { ok: true },
}

describe('admin guild handlers (slice 056)', () => {
  afterEach(() => {
    vi.resetAllMocks()
  })

  it('lists the guilds', async () => {
    vi.mocked(getAdminGuilds).mockResolvedValue({ guilds: [] } as never)
    expect((await callHandler(adminGuildsListHandler)).body).toEqual({
      status: 'ok',
      data: { guilds: [] },
    })
    vi.mocked(getAdminGuilds).mockRejectedValue(new Error('db'))
    expect(errorMessage(await callHandler(adminGuildsListHandler))).toBe('db')
  })

  it('resets the cooldown and clears the strikes of a player', async () => {
    const params = { player_id: SOME_ID }
    expect((await callHandler(adminGuildResetCooldownHandler, { params })).body).toEqual(OK)
    expect(adminResetGuildCooldown).toHaveBeenCalledWith({ player_id: SOME_ID })
    expect((await callHandler(adminGuildClearStrikesHandler, { params })).body).toEqual(OK)
    expect(adminClearGuildStrikes).toHaveBeenCalledWith({ player_id: SOME_ID })
    expect(errorMessage(await callHandler(adminGuildResetCooldownHandler))).toBe(PlayerError.NOT_FOUND)
    expect(errorMessage(await callHandler(adminGuildClearStrikesHandler, { params: { player_id: 'x' } }))).toBe(PlayerError.NOT_FOUND)
  })

  it('fails or refunds a job', async () => {
    const params = { job_id: SOME_ID }
    expect((await callHandler(adminGuildJobHandler('fail'), { params })).body).toEqual(OK)
    expect((await callHandler(adminGuildJobHandler('refund'), { params })).body).toEqual(OK)
    expect(vi.mocked(adminResolveGuildJob).mock.calls.map(([ args ]) => args)).toEqual([
      {
        job_id: SOME_ID,
        action: 'fail',
      },
      {
        job_id: SOME_ID,
        action: 'refund',
      },
    ])
    expect(errorMessage(await callHandler(adminGuildJobHandler('fail'), { params: { job_id: 'x' } }))).toBe(GuildError.JOB_NOT_FOUND)
  })
})
