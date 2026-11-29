import { createServer } from 'http'
import { existsSync } from 'fs'
import path from 'path'
import express, {
  Express, NextFunction, Request, Response
} from 'express'
import bodyParser from 'body-parser'
import cors from 'cors'
import helmet from 'helmet'
import { RequestError } from '@eoneom/api-client'
import { router } from '#web/router'
import { createErrorMiddleware } from '#web/middleware/error'
import { anonymousRateLimitMiddleware } from '#web/middleware/rate-limit'
import { healthGetHandler } from '#web/handler/health/get'
import { healthReadyHandler } from '#web/handler/health/ready'
import {
  setupWebSocketServer, ADMIN_OBSERVABILITY_WS_PATH, GAME_WS_PATH
} from '#web/ws'
import {
  trustProxySetting, webDistDir, webOrigins, webSocketOrigins
} from '#web/config'
import { AppEventBus } from '#app/event-bus'
import { AppLogger } from '#app/port/logger'

/** Every API route lives under this prefix (slice 062), so the web app's own routes never collide with it. */
export const API_PREFIX = '/api'
export const CANONICAL_HEALTH_PATH = `${API_PREFIX}/v1/health`
export const READY_HEALTH_PATH = `${CANONICAL_HEALTH_PATH}/ready`
/** JSON bodies: mail bodies are the largest payload. */
const JSON_BODY_LIMIT = '32kb'

const rawPort = Number.parseInt(
  process.env.HTTP_PORT ?? '3000',
  10
)
const port =
  Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 3000

/**
 * Security headers (slice 062). The Content-Security-Policy is the one of the served web app: its own scripts, styles
 * (inline style attributes are used by React and the Konva canvas), images and fonts (also `data:` / `blob:`), and
 * the API and WebSocket on the same host. The API answers JSON with the same headers, which costs nothing.
 */
const securityHeaders = (origins: string[]) => {
  const all_https = origins.every(origin => origin.startsWith('https://'))
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        'default-src': [ '\'self\'' ],
        'script-src': [ '\'self\'' ],
        'script-src-attr': [ '\'none\'' ],
        'style-src': [
          '\'self\'',
          '\'unsafe-inline\'' 
        ],
        'img-src': [
          '\'self\'',
          'data:',
          'blob:' 
        ],
        'font-src': [
          '\'self\'',
          'data:' 
        ],
        'connect-src': [
          '\'self\'',
          ...origins,
          ...webSocketOrigins(origins) 
        ],
        'manifest-src': [ '\'self\'' ],
        'worker-src': [
          '\'self\'',
          'blob:' 
        ],
        'object-src': [ '\'none\'' ],
        'base-uri': [ '\'self\'' ],
        'form-action': [ '\'self\'' ],
        'frame-ancestors': [ '\'none\'' ],
        ...(all_https ? { 'upgrade-insecure-requests': [] } : {}),
      },
    },
    // The dev web app (another port of the same host) reads API responses through CORS; `same-site` keeps that working.
    crossOriginResourcePolicy: { policy: 'same-site' },
    // HSTS only means something over HTTPS; the reverse proxy may send its own.
    strictTransportSecurity: all_https ? { maxAge: 31536000 } : false,
  })
}

/** Written by the web build next to `index.html` (`{ "id": "<commit sha or build time>" }`). */
const WEB_VERSION_FILE = 'version.json'

const hasFileExtension = (request_path: string): boolean => {
  const last_segment = request_path.split('/').pop() ?? ''
  return last_segment.includes('.')
}

/**
 * Serves the built web app (slice 062, `WEB_DIST_DIR`): hashed `/assets` cached for a year, other files (pictures) for a
 * day, `index.html` never cached, `version.json` (the build id the open tabs poll for « Nouvelle version disponible »)
 * never stored, and every other GET that is not an API or WebSocket path answered with `index.html`
 * (client-side routes).
 */
const serveWebApp = (app: Express, dist_dir: string, logger: AppLogger): void => {
  const root = path.resolve(dist_dir)
  const index_path = path.join(root, 'index.html')
  if (!existsSync(index_path)) {
    logger.error('WEB_DIST_DIR has no index.html: the web app is not served', { dist_dir: root })
    return
  }
  logger.info('serving the web app', { dist_dir: root })

  app.use('/assets', express.static(path.join(root, 'assets'), {
    index: false,
    immutable: true,
    maxAge: '365d',
  }))
  // A missing hashed asset is an old build: answer 404, never the HTML page.
  app.use('/assets', (_req: Request, res: Response) => {
    res.status(404).end()
  })

  app.use(express.static(root, {
    index: false,
    maxAge: '1d',
    setHeaders: (res, file_path) => {
      if (file_path.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache')
      } else if (path.basename(file_path) === WEB_VERSION_FILE) {
        res.setHeader('Cache-Control', 'no-store')
      }
    },
  }))

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next()
      return
    }
    const is_reserved_path = req.path === API_PREFIX
      || req.path.startsWith(`${API_PREFIX}/`)
      || req.path === GAME_WS_PATH
      || req.path === ADMIN_OBSERVABILITY_WS_PATH
    if (is_reserved_path || hasFileExtension(req.path)) {
      res.status(404).end()
      return
    }
    res.sendFile(index_path, {
      cacheControl: false,
      headers: { 'Cache-Control': 'no-cache' },
    })
  })
}

/** The Express app: API under `/api`, optional web app, error middleware (slice 018, hardened in slice 062). */
export const createHttpApp = ({ logger }: { logger: AppLogger }): Express => {
  const origins = webOrigins()
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', trustProxySetting())
  app.use(securityHeaders(origins))

  const api = express.Router()
  api.use(cors({
    origin: origins,
    maxAge: 600,
  }))
  api.use(bodyParser.json({ limit: JSON_BODY_LIMIT }))
  api.get('/v1/health', healthGetHandler)
  api.get('/v1/health/ready', healthReadyHandler)
  api.use(anonymousRateLimitMiddleware)
  api.use(router())
  api.use((_req: Request, res: Response) => {
    res.status(404).json({
      status: 'nok',
      error_code: RequestError.ROUTE_NOT_FOUND
    })
  })
  app.use(API_PREFIX, api)

  app.get('/health', (_req, res) => {
    res.redirect(308, CANONICAL_HEALTH_PATH)
  })

  const dist_dir = webDistDir()
  if (dist_dir) {
    serveWebApp(app, dist_dir, logger)
  } else {
    app.get('/', (_req, res) => {
      res.redirect(308, CANONICAL_HEALTH_PATH)
    })
  }

  app.use(createErrorMiddleware(logger.child({ component: 'middleware:error' })))
  return app
}

export const launchServer = ({
  logger,
  eventBus
}: {
  logger: AppLogger
  eventBus: AppEventBus
}) => {
  const app = createHttpApp({ logger })

  const server = createServer(app)
  setupWebSocketServer(server, {
    eventBus,
    logger: logger.child({ component: 'web:ws' })
  })

  server.listen(port, () => {
    logger.info('awesome server listening', {
      port,
      web_origins: webOrigins()
    })
  })
}
