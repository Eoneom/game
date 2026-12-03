import type { AddressInfo } from 'node:net'
import { Factory } from '#adapter/factory'
import { Repository } from '#app/port/repository/generic'
import { OnboardingError } from '#core/onboarding/error'
import { createHttpApp } from './http'
import { router } from './router'
import { authMiddleware } from './middleware/auth'
import { isKnownErrorCode } from './known-error-codes'

const PLAYER_ID = '11111111-1111-4111-8111-111111111111'

vi.mock('#app/command/auth/authorize', () => ({ authorizeAuth: vi.fn(async ({ token }: { token: string }) => ({ player_id: token })) }))

const makeLogger = () => {
  const log = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    child: vi.fn(),
  }
  log.child.mockReturnValue(log)
  return log
}

const withServer = async (run: (baseUrl: string) => Promise<void>) => {
  const app = createHttpApp({ logger: makeLogger() as never })
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)
  } finally {
    await new Promise<void>((resolve, reject) => server.close(err => (err ? reject(err) : resolve())))
  }
}

const call = (baseUrl: string, method: string, path: string, token: string | null, body?: unknown) => fetch(`${baseUrl}/api${path}`, {
  method,
  headers: {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: token } : {}),
  },
  body: body === undefined ? undefined : JSON.stringify(body),
})

/** Slice 066: the three first steps routes. */
describe('onboarding routes', () => {
  beforeEach(() => {
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      onboarding: {
        getPlayer: vi.fn(async () => ({
          id: PLAYER_ID,
          name: 'Rivet',
          system_controlled: false,
          created_at: 1,
          tutorial_state: 'pending',
          tutorial_closed_at: null,
          tutorial_closed_step: null,
        })),
      },
    } as unknown as Repository)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('puts the session middleware first on the three routes', () => {
    const layers = (router() as unknown as { stack: { route?: { path: string, stack: { handle: unknown }[] } }[] }).stack
      .filter(layer => layer.route?.path.startsWith('/player/onboarding'))
    expect(layers.map(layer => layer.route?.path)).toEqual([
      '/player/onboarding',
      '/player/onboarding/seen',
      '/player/onboarding/tutorial',
    ])
    layers.forEach(layer => {
      expect(layer.route?.stack[0].handle).toBe(authMiddleware)
    })
  })

  it('refuses a request without a token', async () => {
    await withServer(async (baseUrl) => {
      for (const [
        method,
        path,
      ] of [
          [
            'GET',
            '/player/onboarding',
          ],
          [
            'POST',
            '/player/onboarding/seen',
          ],
          [
            'POST',
            '/player/onboarding/tutorial',
          ],
        ]) {
        const json = await (await call(baseUrl, method, path, null, method === 'POST' ? {} : undefined)).json()
        expect(json.status).toBe('nok')
      }
    })
  })

  it('answers the validation errors with their codes, all registered', async () => {
    await withServer(async (baseUrl) => {
      expect(await (await call(baseUrl, 'POST', '/player/onboarding/seen', PLAYER_ID, { entry: 'profile' })).json()).toEqual({
        status: 'nok',
        error_code: OnboardingError.ENTRY_INVALID,
      })
      expect(await (await call(baseUrl, 'POST', '/player/onboarding/tutorial', PLAYER_ID, {
        outcome: 'nope',
        step: 1,
      })).json()).toEqual({
        status: 'nok',
        error_code: OnboardingError.TUTORIAL_OUTCOME_INVALID,
      })
      expect(await (await call(baseUrl, 'POST', '/player/onboarding/tutorial', PLAYER_ID, {
        outcome: 'skipped',
        step: 9,
      })).json()).toEqual({
        status: 'nok',
        error_code: OnboardingError.TUTORIAL_STEP_INVALID,
      })
    })
    expect(Object.values(OnboardingError).every(isKnownErrorCode)).toBe(true)
  })
})
