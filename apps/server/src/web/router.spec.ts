import {
  mkdtempSync, mkdirSync, rmSync, writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { AddressInfo } from 'node:net'
import { RequestError } from '@eoneom/api-client'
import { Factory } from '#adapter/factory'
import { Repository } from '#app/port/repository/generic'
import { JobQueue } from '#app/port/job-queue'
import { createHttpApp } from './http'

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
  const address = server.address() as AddressInfo
  try {
    await run(`http://127.0.0.1:${address.port}`)
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()))
    })
  }
}

/** The composed HTTP app (`createHttpApp`): API under `/api`, health, hardening and the served web app (slice 062). */
describe('http app', () => {
  let dist_dir: string | null = null

  beforeEach(() => {
    delete process.env.WEB_ORIGIN
    delete process.env.WEB_DIST_DIR
    delete process.env.TRUST_PROXY
  })

  afterEach(() => {
    vi.restoreAllMocks()
    if (dist_dir) {
      rmSync(dist_dir, {
        recursive: true,
        force: true
      })
      dist_dir = null
    }
  })

  describe('health routes', () => {
    it('GET /api/v1/health is public and returns status ok', async () => {
      await withServer(async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/v1/health`)
        expect(res.status).toBe(200)
        expect(await res.json()).toEqual({ status: 'ok' })
      })
    })

    it('GET /health redirects to canonical URL', async () => {
      await withServer(async (baseUrl) => {
        const res = await fetch(`${baseUrl}/health`, { redirect: 'manual' })
        expect(res.status).toBe(308)
        expect(res.headers.get('location')).toBe('/api/v1/health')
      })
    })

    it('GET / redirects to canonical URL when no web app is served', async () => {
      await withServer(async (baseUrl) => {
        const res = await fetch(`${baseUrl}/`, { redirect: 'manual' })
        expect(res.status).toBe(308)
        expect(res.headers.get('location')).toBe('/api/v1/health')
      })
    })

    it('GET /api/v1/health/ready checks the database and the job queue', async () => {
      const ping = vi.fn().mockResolvedValue(undefined)
      const isReady = vi.fn().mockResolvedValue(true)
      vi.spyOn(Factory, 'getRepository').mockReturnValue({ ping } as unknown as Repository)
      vi.spyOn(Factory, 'getJobQueue').mockReturnValue({ isReady } as unknown as JobQueue)

      await withServer(async (baseUrl) => {
        const ok = await fetch(`${baseUrl}/api/v1/health/ready`)
        expect(ok.status).toBe(200)
        expect(await ok.json()).toEqual({
          status: 'ok',
          checks: {
            database: true,
            job_queue: true
          }
        })

        ping.mockRejectedValue(new Error('connection refused'))
        const down = await fetch(`${baseUrl}/api/v1/health/ready`)
        expect(down.status).toBe(503)
        expect((await down.json()).checks).toEqual({
          database: false,
          job_queue: true
        })
      })
    })
  })

  describe('API hardening', () => {
    it('answers CORS only for WEB_ORIGIN', async () => {
      process.env.WEB_ORIGIN = 'https://eoneom.example'
      await withServer(async (baseUrl) => {
        const allowed = await fetch(`${baseUrl}/api/v1/health`, { headers: { Origin: 'https://eoneom.example' } })
        expect(allowed.headers.get('access-control-allow-origin')).toBe('https://eoneom.example')

        const foreign = await fetch(`${baseUrl}/api/v1/health`, { headers: { Origin: 'https://evil.example' } })
        expect(foreign.headers.get('access-control-allow-origin')).toBeNull()
      })
    })

    it('sends security headers with the web app CSP', async () => {
      process.env.WEB_ORIGIN = 'https://eoneom.example'
      await withServer(async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/v1/health`)
        const csp = res.headers.get('content-security-policy') ?? ''
        expect(csp).toContain('script-src \'self\'')
        expect(csp).toContain('connect-src \'self\' https://eoneom.example wss://eoneom.example')
        expect(csp).toContain('frame-ancestors \'none\'')
        expect(res.headers.get('x-content-type-options')).toBe('nosniff')
        expect(res.headers.get('strict-transport-security')).toContain('max-age=31536000')
        expect(res.headers.get('x-powered-by')).toBeNull()
      })
    })

    it('answers unknown API paths with a JSON 404', async () => {
      await withServer(async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/nothing-here`)
        expect(res.status).toBe(404)
        expect(await res.json()).toEqual({
          status: 'nok',
          error_code: RequestError.ROUTE_NOT_FOUND
        })
      })
    })

    it('refuses JSON bodies over 32 KB', async () => {
      await withServer(async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/player/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            player_name: 'a',
            password: 'x'.repeat(40 * 1024)
          }),
        })
        expect(res.status).toBe(413)
        expect(await res.json()).toEqual({
          status: 'nok',
          error_code: RequestError.TOO_LARGE
        })
      })
    })

    it('requires a token on game routes', async () => {
      await withServer(async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/city`)
        expect(res.status).toBe(401)
        expect(await res.json()).toEqual({
          status: 'nok',
          error_code: RequestError.TOKEN_NOT_FOUND
        })
      })
    })
  })

  describe('web app (WEB_DIST_DIR)', () => {
    const makeDist = (): string => {
      const dir = mkdtempSync(path.join(tmpdir(), 'eoneom-dist-'))
      mkdirSync(path.join(dir, 'assets'))
      mkdirSync(path.join(dir, 'buildings'))
      writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>Eoneom</title>')
      writeFileSync(path.join(dir, 'assets', 'index-abc123.js'), 'console.log(1)')
      writeFileSync(path.join(dir, 'buildings', 'farm.webp'), 'img')
      writeFileSync(path.join(dir, 'version.json'), '{"id":"abc123"}')
      return dir
    }

    it('serves hashed assets for a year, pictures for a day, index.html uncached and version.json never stored', async () => {
      dist_dir = makeDist()
      process.env.WEB_DIST_DIR = dist_dir
      await withServer(async (baseUrl) => {
        const asset = await fetch(`${baseUrl}/assets/index-abc123.js`)
        expect(asset.status).toBe(200)
        expect(asset.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')

        const picture = await fetch(`${baseUrl}/buildings/farm.webp`)
        expect(picture.status).toBe(200)
        expect(picture.headers.get('cache-control')).toBe('public, max-age=86400')

        const version = await fetch(`${baseUrl}/version.json`)
        expect(version.status).toBe(200)
        expect(version.headers.get('cache-control')).toBe('no-store')
        expect(await version.json()).toEqual({ id: 'abc123' })

        const index = await fetch(`${baseUrl}/`)
        expect(index.status).toBe(200)
        expect(index.headers.get('cache-control')).toBe('no-cache')
        expect(await index.text()).toContain('<title>Eoneom</title>')
      })
    })

    it('falls back to index.html for deep links, never for API, WebSocket or file paths', async () => {
      dist_dir = makeDist()
      process.env.WEB_DIST_DIR = dist_dir
      await withServer(async (baseUrl) => {
        const deep = await fetch(`${baseUrl}/city/0b0c/world/map`)
        expect(deep.status).toBe(200)
        expect(deep.headers.get('cache-control')).toBe('no-cache')
        expect(await deep.text()).toContain('<title>Eoneom</title>')

        expect((await fetch(`${baseUrl}/ranking`)).status).toBe(200)
        expect((await fetch(`${baseUrl}/api/ranking`)).status).toBe(401)
        expect((await fetch(`${baseUrl}/ws`)).status).toBe(404)
        expect((await fetch(`${baseUrl}/assets/missing-old.js`)).status).toBe(404)
        expect((await fetch(`${baseUrl}/missing.png`)).status).toBe(404)
      })
    })
  })
})
