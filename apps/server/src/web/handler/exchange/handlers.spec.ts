import { placeExchangeOrder } from '#app/command/exchange/place'
import { cancelExchangeOrder } from '#app/command/exchange/cancel'
import { ExchangeEstimateQuery } from '#query/exchange/estimate'
import { ExchangeMineQuery } from '#query/exchange/mine'
import { ExchangeBookQuery } from '#query/exchange/book'
import { ExchangeTradesQuery } from '#query/exchange/trades'
import { ExchangeSummaryQuery } from '#query/exchange/summary'
import { TroopCode } from '#core/troop/constant/code'
import {
  HANDLER_PLAYER_ID,
  SOME_ID,
  callHandler,
} from '#web/test-support/handler'
import {
  exchangeCancelOrderHandler,
  exchangeEstimateOrderHandler,
  exchangeMineHandler,
  exchangePlaceOrderHandler,
} from './order'
import {
  exchangeBookHandler,
  exchangeSummaryHandler,
  exchangeTradesHandler,
} from './book'

vi.mock('#app/command/exchange/place')
vi.mock('#app/command/exchange/cancel')

const FORM = {
  city_id: SOME_ID,
  side: 'buy',
  resource: 'plastic',
  lots: 3,
  price: 25,
}

describe('exchange handlers (slice 035)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.resetAllMocks()
  })

  it('places an order from the form fields', async () => {
    vi.mocked(placeExchangeOrder).mockResolvedValue({ order_id: 'o1' } as never)
    const call = await callHandler(exchangePlaceOrderHandler, { body: FORM })
    expect(placeExchangeOrder).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      ...FORM,
    })
    expect(call.body).toEqual({
      status: 'ok',
      data: { order_id: 'o1' },
    })
  })

  it('estimates an order form', async () => {
    const run = vi.spyOn(ExchangeEstimateQuery.prototype, 'run').mockResolvedValue({ duration: 60 } as never)
    const call = await callHandler(exchangeEstimateOrderHandler, { body: FORM })
    expect(run).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      ...FORM,
    })
    expect(call.body).toEqual({
      status: 'ok',
      data: { duration: 60 },
    })
  })

  it('cancels an order by id', async () => {
    const call = await callHandler(exchangeCancelOrderHandler, { params: { order_id: 'o1' } })
    expect(cancelExchangeOrder).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      order_id: 'o1',
    })
    expect(call.body).toEqual({ status: 'ok' })
  })

  it('answers the player\'s open and closed orders with their reservations', async () => {
    const order = {
      id: 'o1',
      city_id: SOME_ID,
      side: 'sell',
      resource: 'mushroom',
      lots: 4,
      filled_lots: 1,
      price: 30,
      status: 'open',
      created_at: 1,
      closed_at: null,
      expires_at: 99,
    }
    vi.spyOn(ExchangeMineQuery.prototype, 'run').mockResolvedValue({
      open: [
        {
          order,
          city_name: 'Harbor',
          reserved_resources: { mushroom: 300 },
          reserved_carriers: [
            {
              troop_code: TroopCode.HAULER,
              count: 2,
            },
          ],
        },
      ],
      closed: [],
      trading_posts: 1,
    } as never)
    const call = await callHandler(exchangeMineHandler)
    expect(call.body).toEqual({
      status: 'ok',
      data: {
        open: [
          {
            ...order,
            city_name: 'Harbor',
            reserved_resources: { mushroom: 300 },
            reserved_carriers: [
              {
                code: TroopCode.HAULER,
                count: 2,
              },
            ],
          },
        ],
        closed: [],
        trading_posts: 1,
      },
    })
  })

  it('answers the book, the summary and the trades of a resource', async () => {
    const book = vi.spyOn(ExchangeBookQuery.prototype, 'run').mockResolvedValue({ bids: [] } as never)
    const trades = vi.spyOn(ExchangeTradesQuery.prototype, 'run').mockResolvedValue({ trades: [] } as never)
    vi.spyOn(ExchangeSummaryQuery.prototype, 'run').mockResolvedValue({ pairs: [] } as never)
    expect((await callHandler(exchangeBookHandler, { query: { resource: 'plasma' } })).body).toEqual({
      status: 'ok',
      data: { bids: [] },
    })
    expect(book).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      resource: 'plasma',
    })
    expect((await callHandler(exchangeTradesHandler, { query: { resource: 'plasma' } })).body).toEqual({
      status: 'ok',
      data: { trades: [] },
    })
    expect(trades).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      resource: 'plasma',
    })
    expect((await callHandler(exchangeSummaryHandler)).body).toEqual({
      status: 'ok',
      data: { pairs: [] },
    })
  })

  it('passes a missing player context to the error middleware', async () => {
    for (const handler of [
      exchangePlaceOrderHandler,
      exchangeEstimateOrderHandler,
      exchangeCancelOrderHandler,
      exchangeMineHandler,
      exchangeBookHandler,
      exchangeSummaryHandler,
      exchangeTradesHandler,
    ]) {
      const call = await callHandler(handler, {}, {})
      expect(call.error).toBeInstanceOf(Error)
      expect(call.body).toBeUndefined()
    }
  })
})
