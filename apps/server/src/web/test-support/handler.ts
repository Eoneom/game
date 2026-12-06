import {
  vi,
  type Mock,
} from 'vitest'
import type {
  NextFunction,
  Request,
  Response,
} from 'express'

/** The signed-in player of the handler specs. */
export const HANDLER_PLAYER_ID = '11111111-1111-4111-8111-111111111111'

/** A well-formed id for path params and bodies. */
export const SOME_ID = '22222222-2222-4222-8222-222222222222'

type Handler = (req: Request, res: Response, next: NextFunction) => unknown

interface HandlerCall {
  res: {
    status: Mock
    json: Mock
    send: Mock
    end: Mock
    setHeader: Mock
    locals: Record<string, unknown>
  }
  next: Mock
  /** The first JSON body answered, or `undefined`. */
  body: unknown
  /** The first status set, or `undefined` (Express then answers 200). */
  status: number | undefined
  /** The error passed to `next`, or `undefined`. */
  error: unknown
}

/** Runs an Express handler with a fake request and response, the player signed in unless `locals` says otherwise. */
export async function callHandler(
  handler: Handler,
  req: { params?: Record<string, unknown>, query?: Record<string, unknown>, body?: unknown, headers?: Record<string, unknown> } = {},
  locals: Record<string, unknown> = { player_id: HANDLER_PLAYER_ID },
): Promise<HandlerCall> {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    send: vi.fn().mockReturnThis(),
    end: vi.fn().mockReturnThis(),
    setHeader: vi.fn().mockReturnThis(),
    locals,
  }
  const next = vi.fn()
  await handler({
    params: {},
    query: {},
    headers: {},
    ...req,
  } as unknown as Request, res as unknown as Response, next as unknown as NextFunction)
  return {
    res,
    next,
    body: res.json.mock.calls[0]?.[0],
    status: res.status.mock.calls[0]?.[0],
    error: next.mock.calls[0]?.[0],
  }
}

/** The message of the error passed to `next`. */
export const errorMessage = (call: HandlerCall): string | undefined => call.error instanceof Error ? call.error.message : undefined
