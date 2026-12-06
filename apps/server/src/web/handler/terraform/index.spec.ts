import {
  cancelTerraformProject,
  startTerraformProject,
} from '#app/command/terraform/project'
import {
  cancelOutpostTerraform,
  orderOutpostTerraform,
  resumeOutpostTerraform,
} from '#app/command/terraform/work'
import { getCityTerraform } from '#app/query/terraform/city'
import { getOutpostTerraform } from '#app/query/terraform/outpost'
import { CityError } from '#core/city/error'
import { OutpostError } from '#core/outpost/error'
import {
  HANDLER_PLAYER_ID,
  SOME_ID,
  callHandler,
  errorMessage,
} from '#web/test-support/handler'
import {
  terraformCityCancelHandler,
  terraformCityGetHandler,
  terraformCityStartHandler,
  terraformOutpostCancelHandler,
  terraformOutpostGetHandler,
  terraformOutpostOrderHandler,
  terraformOutpostResumeHandler,
} from './index'

vi.mock('#app/command/terraform/project')
vi.mock('#app/command/terraform/work')
vi.mock('#app/query/terraform/city')
vi.mock('#app/query/terraform/outpost')

const CITY_VIEW = { project: null }
const OUTPOST_VIEW = { work: null }

describe('terraform handlers (slice 060)', () => {
  beforeEach(() => {
    vi.mocked(getCityTerraform).mockResolvedValue(CITY_VIEW as never)
    vi.mocked(getOutpostTerraform).mockResolvedValue(OUTPOST_VIEW as never)
  })

  afterEach(() => {
    vi.resetAllMocks()
  })

  it('answers, starts and cancels a city project', async () => {
    const params = { city_id: SOME_ID }
    expect((await callHandler(terraformCityGetHandler, { params })).body).toEqual({
      status: 'ok',
      data: CITY_VIEW,
    })
    const start = await callHandler(terraformCityStartHandler, {
      params,
      body: {
        track: 'irrigation',
        tier: 2,
      },
    })
    expect(startTerraformProject).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      city_id: SOME_ID,
      track: 'irrigation',
      tier: 2,
    })
    expect(start.body).toEqual({
      status: 'ok',
      data: CITY_VIEW,
    })
    vi.mocked(cancelTerraformProject).mockResolvedValue({ refund: { plastic: 8 } } as never)
    expect((await callHandler(terraformCityCancelHandler, { params })).body).toEqual({
      status: 'ok',
      data: { refund: { plastic: 8 } },
    })
  })

  it('refuses a malformed city id', async () => {
    for (const handler of [
      terraformCityGetHandler,
      terraformCityStartHandler,
      terraformCityCancelHandler,
    ]) {
      expect(errorMessage(await callHandler(handler, { params: { city_id: 'x' } }))).toBe(CityError.NOT_FOUND)
    }
    expect(errorMessage(await callHandler(terraformCityGetHandler))).toBe(CityError.NOT_FOUND)
    expect(startTerraformProject).not.toHaveBeenCalled()
  })

  it('answers and orders an outpost work, the engineer only when asked for', async () => {
    const params = { outpost_id: SOME_ID }
    expect((await callHandler(terraformOutpostGetHandler, { params })).body).toEqual({
      status: 'ok',
      data: OUTPOST_VIEW,
    })
    vi.mocked(orderOutpostTerraform).mockResolvedValue({ movement_id: 'm1' } as never)
    const order = await callHandler(terraformOutpostOrderHandler, {
      params,
      body: {
        type: 'drain',
        tier: 1,
        city_id: SOME_ID,
        engineer: true,
      },
    })
    expect(orderOutpostTerraform).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      outpost_id: SOME_ID,
      type: 'drain',
      tier: 1,
      city_id: SOME_ID,
      engineer: true,
    })
    expect(order.body).toEqual({
      status: 'ok',
      data: {
        ...OUTPOST_VIEW,
        movement_id: 'm1',
      },
    })
    await callHandler(terraformOutpostOrderHandler, {
      params,
      body: {
        city_id: SOME_ID,
        engineer: 'yes',
      },
    })
    expect(vi.mocked(orderOutpostTerraform).mock.calls[1][0].engineer).toBe(false)
    expect(errorMessage(await callHandler(terraformOutpostOrderHandler, {
      params,
      body: undefined,
    }))).toBe(CityError.NOT_FOUND)
  })

  it('cancels and resumes an outpost work', async () => {
    const params = { outpost_id: SOME_ID }
    expect((await callHandler(terraformOutpostCancelHandler, { params })).body).toEqual({
      status: 'ok',
      data: { refund: null },
    })
    expect(cancelOutpostTerraform).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      outpost_id: SOME_ID,
    })
    expect((await callHandler(terraformOutpostResumeHandler, { params })).body).toEqual({
      status: 'ok',
      data: OUTPOST_VIEW,
    })
    expect(resumeOutpostTerraform).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      outpost_id: SOME_ID,
    })
  })

  it('refuses a malformed outpost id', async () => {
    for (const handler of [
      terraformOutpostGetHandler,
      terraformOutpostOrderHandler,
      terraformOutpostCancelHandler,
      terraformOutpostResumeHandler,
    ]) {
      expect(errorMessage(await callHandler(handler, { params: { outpost_id: 'nope' } }))).toBe(OutpostError.NOT_FOUND)
    }
    expect(errorMessage(await callHandler(terraformOutpostGetHandler))).toBe(OutpostError.NOT_FOUND)
  })
})
