import { setRouteRefusals } from '#app/command/alliance/route-refusals'
import { createResourceRoute } from '#app/command/route/create'
import {
  deleteResourceRoute,
  pauseResourceRoute,
  resumeResourceRoute,
} from '#app/command/route/state'
import { updateResourceRoute } from '#app/command/route/update'
import { listResourceRoutes } from '#app/query/route/list'
import { RouteError } from '#core/route/error'
import {
  HANDLER_PLAYER_ID,
  SOME_ID,
  callHandler,
  errorMessage,
} from '#web/test-support/handler'
import {
  allianceRouteRefusalsHandler,
  routeCreateHandler,
  routeDeleteHandler,
  routeListHandler,
  routePauseHandler,
  routeResumeHandler,
  routeUpdateHandler,
} from './index'

vi.mock('#app/command/alliance/route-refusals')
vi.mock('#app/command/route/create')
vi.mock('#app/command/route/state')
vi.mock('#app/command/route/update')
vi.mock('#app/query/route/list')

const ROUTE = {
  id: SOME_ID,
  name: 'Supply',
}
const DEFINITION = {
  name: 'Supply',
  origin: { city_id: 'a' },
  destination: { city_id: 'b' },
  carriers: [],
  cargo: { plastic: 10 },
  rule: { kind: 'fixed' },
}

describe('resource route handlers (slice 061)', () => {
  beforeEach(() => {
    vi.mocked(listResourceRoutes).mockResolvedValue([
      {
        id: 'other',
      },
      ROUTE,
    ] as never)
    for (const command of [
      createResourceRoute,
      updateResourceRoute,
      pauseResourceRoute,
      resumeResourceRoute,
    ]) {
      vi.mocked(command).mockResolvedValue({ id: SOME_ID } as never)
    }
  })

  afterEach(() => {
    vi.resetAllMocks()
  })

  const okRoute = {
    status: 'ok',
    data: { route: ROUTE },
  }

  it('lists the routes of the player', async () => {
    const call = await callHandler(routeListHandler)
    expect(listResourceRoutes).toHaveBeenCalledWith({ player_id: HANDLER_PLAYER_ID })
    expect((call.body as { data: { routes: unknown[] } }).data.routes).toHaveLength(2)
  })

  it('creates a route from the body fields and answers it as listed', async () => {
    const call = await callHandler(routeCreateHandler, {
      body: {
        ...DEFINITION,
        extra: 'ignored',
      },
    })
    expect(createResourceRoute).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      input: DEFINITION,
    })
    expect(call.body).toEqual(okRoute)

    await callHandler(routeCreateHandler, { body: undefined })
    expect(vi.mocked(createResourceRoute).mock.calls[1][0].input).toEqual({
      name: undefined,
      origin: undefined,
      destination: undefined,
      carriers: undefined,
      cargo: undefined,
      rule: undefined,
    })
  })

  it('answers route:not-found when the changed route is no longer listed', async () => {
    vi.mocked(listResourceRoutes).mockResolvedValue([])
    expect(errorMessage(await callHandler(routeCreateHandler, { body: DEFINITION }))).toBe(RouteError.NOT_FOUND)
  })

  it('updates, pauses and resumes a route by id', async () => {
    const params = { route_id: SOME_ID }
    expect((await callHandler(routeUpdateHandler, {
      params,
      body: DEFINITION,
    })).body).toEqual(okRoute)
    expect(updateResourceRoute).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      route_id: SOME_ID,
      input: DEFINITION,
    })
    expect((await callHandler(routePauseHandler, { params })).body).toEqual(okRoute)
    expect((await callHandler(routeResumeHandler, { params })).body).toEqual(okRoute)
    expect(pauseResourceRoute).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      route_id: SOME_ID,
    })
    expect(resumeResourceRoute).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      route_id: SOME_ID,
    })
  })

  it('deletes a route and refuses malformed ids everywhere', async () => {
    const call = await callHandler(routeDeleteHandler, { params: { route_id: SOME_ID } })
    expect(deleteResourceRoute).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      route_id: SOME_ID,
    })
    expect(call.body).toEqual({
      status: 'ok',
      data: { route_id: SOME_ID },
    })
    for (const handler of [
      routeUpdateHandler,
      routePauseHandler,
      routeResumeHandler,
      routeDeleteHandler,
    ]) {
      expect(errorMessage(await callHandler(handler, { params: { route_id: '../x' } }))).toBe(RouteError.NOT_FOUND)
    }
    expect(errorMessage(await callHandler(routeDeleteHandler))).toBe(RouteError.NOT_FOUND)
  })

  it('stores the alliance route refusals and answers the kept list', async () => {
    vi.mocked(setRouteRefusals).mockResolvedValue([ SOME_ID ])
    const call = await callHandler(allianceRouteRefusalsHandler, { body: { refused_player_ids: [ SOME_ID, SOME_ID ] } })
    expect(setRouteRefusals).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      refused_player_ids: [ SOME_ID, SOME_ID ],
    })
    expect(call.body).toEqual({
      status: 'ok',
      data: { refused_player_ids: [ SOME_ID ] },
    })
    await callHandler(allianceRouteRefusalsHandler, { body: undefined })
    expect(vi.mocked(setRouteRefusals).mock.calls[1][0].refused_player_ids).toBeUndefined()
  })
})
