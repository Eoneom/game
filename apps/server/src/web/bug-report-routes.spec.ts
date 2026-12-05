import type { AddressInfo } from 'node:net'
import { RequestError } from '@eoneom/api-client'
import { AdminError } from '#core/admin/error'
import { BugReportError } from '#core/bug-report/error'
import { BugReportEntity } from '#core/bug-report/entity'
import { FactionCode } from '#core/faction/constant/code'
import { PlayerEntity } from '#core/player/entity'
import { Factory } from '#adapter/factory'
import { Repository } from '#app/port/repository/generic'
import { createHttpApp } from './http'
import { router } from './router'
import { adminMiddleware } from './middleware/admin'
import { authMiddleware } from './middleware/auth'

const admin = PlayerEntity.initPlayer({
  name: 'Operateur',
  faction_code: FactionCode.THE_CONFEDERATION
})
const player = PlayerEntity.initPlayer({
  name: 'Joueur',
  faction_code: FactionCode.THE_CONFEDERATION
})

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

const REPORT_ID = '0b5b2a49-0f7c-4a5e-9a39-7c0c1a2b3c4d'

const report = BugReportEntity.create({
  id: REPORT_ID,
  player_id: player.id,
  description: 'La carte reste noire',
  context: { page: '/ranking' },
  status: 'open',
  outcome: null,
  note: null,
  closed_by: null,
  closed_at: null,
  created_at: 1,
})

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

const call = (baseUrl: string, method: string, path: string, token: string, body?: unknown) => fetch(`${baseUrl}/api${path}`, {
  method,
  headers: {
    'Content-Type': 'application/json',
    Authorization: token
  },
  body: body === undefined ? undefined : JSON.stringify(body),
})

const ADMIN_ROUTES: [string, string][] = [
  [
    'GET',
    '/admin/bug-reports'
  ],
  [
    'GET',
    `/admin/bug-reports/${REPORT_ID}`
  ],
  [
    'POST',
    `/admin/bug-reports/${REPORT_ID}/close`
  ],
  [
    'POST',
    `/admin/bug-reports/${REPORT_ID}/reopen`
  ],
]

/** Slice 063: the player route and the admin gate on every admin route. */
describe('bug report routes', () => {
  beforeEach(() => {
    vi.spyOn(Factory, 'getAdminPlayerNames').mockReturnValue([ admin.name ])
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      player: {
        get: vi.fn(async (player_id: string) => (player_id === admin.id ? admin : player)),
        listByIds: vi.fn(async () => [
          admin,
          player
        ]),
      },
      bug_report: {
        list: vi.fn(async () => ({
          reports: [ report ],
          total: 1
        })),
        countOpen: vi.fn(async () => 1),
        get: vi.fn(async () => report),
      },
    } as unknown as Repository)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('puts the admin middleware after the session on every admin bug report route', () => {
    const layers = (router() as unknown as { stack: { route?: { path: string, stack: { handle: unknown }[] } }[] }).stack
      .filter(layer => layer.route?.path.startsWith('/admin/bug-reports'))
    expect(layers).toHaveLength(4)
    layers.forEach(layer => {
      const handles = layer.route?.stack.map(entry => entry.handle) ?? []
      expect(handles.indexOf(authMiddleware)).toBe(0)
      expect(handles.indexOf(adminMiddleware)).toBe(1)
    })
  })

  it('refuses every admin route to a non-admin player', async () => {
    await withServer(async (baseUrl) => {
      for (const [
        method,
        path
      ] of ADMIN_ROUTES) {
        const res = await call(baseUrl, method, path, player.id, method === 'POST' ? { outcome: 'fixed' } : undefined)
        expect(await res.json()).toEqual({
          status: 'nok',
          error_code: AdminError.FORBIDDEN
        })
      }
    })
  })

  it('lists the reports for an admin with the open count', async () => {
    await withServer(async (baseUrl) => {
      const res = await call(baseUrl, 'GET', '/admin/bug-reports?status=all', admin.id)
      const json = await res.json()
      expect(json.status).toBe('ok')
      expect(json.data).toMatchObject({
        total: 1,
        open_count: 1,
        page: 1,
        reports: [
          {
            id: REPORT_ID,
            player: {
              id: player.id,
              name: 'Joueur'
            },
            first_line: 'La carte reste noire',
            page: '/ranking',
            status: 'open'
          } 
        ],
      })
    })
  })

  it('answers the description errors of a player report', async () => {
    await withServer(async (baseUrl) => {
      const res = await call(baseUrl, 'POST', '/bug-report', player.id, {
        description: 'court',
        context: {}
      })
      expect(await res.json()).toEqual({
        status: 'nok',
        error_code: BugReportError.DESCRIPTION_TOO_SHORT
      })
    })
  })

  it('answers HTTP 429 with the client rate-limited code over the report limit (slice 073)', async () => {
    vi.spyOn(Factory, 'getRateLimiter').mockReturnValue({ tryConsume: vi.fn(() => false) } as never)
    await withServer(async (baseUrl) => {
      const res = await call(baseUrl, 'POST', '/bug-report', player.id, {
        description: 'La carte reste noire',
        context: {}
      })
      expect(res.status).toBe(429)
      expect(await res.json()).toEqual({
        status: 'nok',
        error_code: RequestError.RATE_LIMITED
      })
    })
  })
})
