import {
  abandonGuildJob,
  cancelGuildJob,
  deliverGuildJob,
  postGuildJob,
  takeGuildJob,
} from '#app/command/guild/board'
import {
  convertInHouse,
  layGuildRoad,
  raiseOwnBuilding,
  revealWithMapper,
} from '#app/command/guild/exclusive'
import {
  buyGuildBoost,
  joinGuild,
  leaveGuild,
} from '#app/command/guild/membership'
import { getGuildBoard } from '#app/query/guild/board'
import { getGuildOverview } from '#app/query/guild/overview'
import { GuildError } from '#core/guild/error'
import {
  HANDLER_PLAYER_ID,
  SOME_ID,
  callHandler,
  errorMessage,
} from '#web/test-support/handler'
import {
  guildAbandonJobHandler,
  guildBoardHandler,
  guildBoostHandler,
  guildCancelJobHandler,
  guildConvertHandler,
  guildDeliverJobHandler,
  guildJoinHandler,
  guildLeaveHandler,
  guildMapperHandler,
  guildOverviewHandler,
  guildPostJobHandler,
  guildRaiseHandler,
  guildRoadHandler,
  guildTakeJobHandler,
} from './index'

vi.mock('#app/command/guild/board')
vi.mock('#app/command/guild/exclusive')
vi.mock('#app/command/guild/membership')
vi.mock('#app/query/guild/board')
vi.mock('#app/query/guild/overview')

const OVERVIEW = { guilds: [] }
const JOB = {
  id: SOME_ID,
  status: 'open',
}

describe('guild handlers (slice 056)', () => {
  beforeEach(() => {
    vi.mocked(getGuildOverview).mockResolvedValue(OVERVIEW as never)
    for (const command of [
      postGuildJob,
      takeGuildJob,
      abandonGuildJob,
      cancelGuildJob,
      deliverGuildJob,
    ]) {
      vi.mocked(command).mockResolvedValue(JOB as never)
    }
  })

  afterEach(() => {
    vi.resetAllMocks()
  })

  const okOverview = {
    status: 'ok',
    data: OVERVIEW,
  }

  it('answers the overview, after joining or leaving a guild', async () => {
    expect((await callHandler(guildOverviewHandler)).body).toEqual(okOverview)
    expect((await callHandler(guildJoinHandler, { body: { guild_code: 'smiths' } })).body).toEqual(okOverview)
    expect(joinGuild).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      guild_code: 'smiths',
    })
    await callHandler(guildJoinHandler)
    expect(vi.mocked(joinGuild).mock.calls[1][0].guild_code).toBe('')
    expect((await callHandler(guildLeaveHandler)).body).toEqual(okOverview)
    expect(leaveGuild).toHaveBeenCalledWith({ player_id: HANDLER_PLAYER_ID })
  })

  it('buys a boost for a valid city only', async () => {
    expect(errorMessage(await callHandler(guildBoostHandler, {
      body: {
        steps: 2,
        city_id: 'nope',
      },
    }))).toBe(GuildError.INVALID_PARAMS)
    expect(buyGuildBoost).not.toHaveBeenCalled()
    const call = await callHandler(guildBoostHandler, {
      body: {
        steps: '2',
        city_id: SOME_ID,
      },
    })
    expect(buyGuildBoost).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      steps: 2,
      city_id: SOME_ID,
    })
    expect(call.body).toEqual(okOverview)
  })

  it('answers a guild board', async () => {
    vi.mocked(getGuildBoard).mockResolvedValue({ jobs: [] } as never)
    const call = await callHandler(guildBoardHandler, { params: { guild_code: 'smiths' } })
    expect(getGuildBoard).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      guild_code: 'smiths',
    })
    expect(call.body).toEqual({
      status: 'ok',
      data: { jobs: [] },
    })
    await callHandler(guildBoardHandler)
    expect(vi.mocked(getGuildBoard).mock.calls[1][0].guild_code).toBe('')
  })

  it('posts a job with its params, or an empty object when none are given', async () => {
    const call = await callHandler(guildPostJobHandler, {
      params: { guild_code: 'smiths' },
      body: {
        service_code: 'raise',
        params: { building_code: 'mushroom_farm' },
        reward: '30',
        city_id: SOME_ID,
      },
    })
    expect(postGuildJob).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      guild_code: 'smiths',
      service_code: 'raise',
      params: { building_code: 'mushroom_farm' },
      reward: 30,
      city_id: SOME_ID,
    })
    expect(call.body).toEqual({
      status: 'ok',
      data: {
        job_id: SOME_ID,
        status: 'open',
      },
    })
    await callHandler(guildPostJobHandler, {
      params: {},
      body: {
        params: null,
        city_id: SOME_ID,
      },
    })
    expect(vi.mocked(postGuildJob).mock.calls[1][0]).toMatchObject({
      guild_code: '',
      service_code: '',
      params: {},
    })
  })

  it('takes, abandons, cancels and delivers a job by id', async () => {
    const params = { job_id: SOME_ID }
    await callHandler(guildTakeJobHandler, {
      params,
      body: { city_id: SOME_ID },
    })
    await callHandler(guildTakeJobHandler, { params })
    expect(vi.mocked(takeGuildJob).mock.calls.map(([ args ]) => args.city_id)).toEqual([
      SOME_ID,
      undefined,
    ])
    for (const handler of [
      guildAbandonJobHandler,
      guildCancelJobHandler,
      guildDeliverJobHandler,
    ]) {
      const call = await callHandler(handler, { params })
      expect(call.body).toEqual({
        status: 'ok',
        data: {
          job_id: SOME_ID,
          status: 'open',
        },
      })
    }
    for (const command of [
      abandonGuildJob,
      cancelGuildJob,
      deliverGuildJob,
    ]) {
      expect(command).toHaveBeenCalledWith({
        player_id: HANDLER_PLAYER_ID,
        job_id: SOME_ID,
      })
    }
  })

  it('refuses a malformed job id', async () => {
    for (const handler of [
      guildTakeJobHandler,
      guildAbandonJobHandler,
      guildCancelJobHandler,
      guildDeliverJobHandler,
    ]) {
      expect(errorMessage(await callHandler(handler, { params: { job_id: 'x' } }))).toBe(GuildError.JOB_NOT_FOUND)
    }
    expect(errorMessage(await callHandler(guildTakeJobHandler))).toBe(GuildError.JOB_NOT_FOUND)
  })

  it('converts in the trading house and answers what was received', async () => {
    vi.mocked(convertInHouse).mockResolvedValue({ received: 80 } as never)
    const call = await callHandler(guildConvertHandler, {
      body: {
        city_id: SOME_ID,
        from: 'plastic',
        to: 'mushroom',
        amount: '100',
      },
    })
    expect(convertInHouse).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      city_id: SOME_ID,
      from: 'plastic',
      to: 'mushroom',
      amount: 100,
    })
    expect(call.body).toEqual({
      status: 'ok',
      data: {
        ok: true,
        received: 80,
      },
    })
  })

  it('raises an own building', async () => {
    const call = await callHandler(guildRaiseHandler, {
      body: {
        city_id: SOME_ID,
        building_code: 'research_lab',
      },
    })
    expect(raiseOwnBuilding).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      city_id: SOME_ID,
      building_code: 'research_lab',
    })
    expect(call.body).toEqual({
      status: 'ok',
      data: { ok: true },
    })
    await callHandler(guildRaiseHandler, { body: { city_id: SOME_ID } })
    expect(vi.mocked(raiseOwnBuilding).mock.calls[1][0].building_code).toBe('')
  })

  it('lays a road only toward whole coordinates', async () => {
    expect(errorMessage(await callHandler(guildRoadHandler, { body: { city_id: SOME_ID } }))).toBe(GuildError.INVALID_ROAD)
    expect(errorMessage(await callHandler(guildRoadHandler, {
      body: {
        city_id: SOME_ID,
        destination: {
          x: 1.5,
          y: 2,
        },
      },
    }))).toBe(GuildError.INVALID_ROAD)
    expect(layGuildRoad).not.toHaveBeenCalled()
    const call = await callHandler(guildRoadHandler, {
      body: {
        city_id: SOME_ID,
        destination: {
          x: '4',
          y: 5,
        },
      },
    })
    expect(layGuildRoad).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      city_id: SOME_ID,
      destination: {
        x: 4,
        y: 5,
      },
    })
    expect(call.body).toEqual({
      status: 'ok',
      data: { ok: true },
    })
  })

  it('reveals with the mapper and answers the revealed count', async () => {
    vi.mocked(revealWithMapper).mockResolvedValue({ revealed: 14 } as never)
    const call = await callHandler(guildMapperHandler, { body: { city_id: SOME_ID } })
    expect(call.body).toEqual({
      status: 'ok',
      data: {
        ok: true,
        revealed: 14,
      },
    })
    expect(errorMessage(await callHandler(guildMapperHandler, { body: {} }))).toBe(GuildError.INVALID_PARAMS)
  })
})
