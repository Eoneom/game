import {
  NextFunction, Request, Response
} from 'express'
import { gzipSync } from 'zlib'
import { WorldTerrainQuery } from '#query/world/terrain'

/**
 * Under its key (`?key=seed:generator_version:road_revision`) the terrain never changes: cached for a year (slice 055
 * §8). A road laid by « Tracer une route » bumps `road_revision` (slice 056), hence the ETag.
 */
const KEYED_CACHE_CONTROL = 'public, max-age=31536000, immutable'
/**
 * Without the key the browser revalidates with the ETag (a 304 most of the time): a database reset gives a new
 * world under the same URL, which an immutable answer would hide for a year.
 */
const UNKEYED_CACHE_CONTROL = 'public, no-cache'

let encoded: { key: string, json: Buffer, gzip: Buffer } | null = null

/** `GET /world/terrain`: one JSON document, gzip-compressed once per process, with an ETag on the world key. */
export const worldTerrainHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const data = await new WorldTerrainQuery().run()
    const key = `${data.seed}:${data.generator_version}:${data.road_revision}`
    if (!encoded || encoded.key !== key) {
      const json = Buffer.from(JSON.stringify({
        status: 'ok',
        data,
      }))
      encoded = {
        key,
        json,
        gzip: gzipSync(json),
      }
    }
    const etag = `"${key}"`
    res.setHeader('ETag', etag)
    res.setHeader('Cache-Control', req.query.key === key ? KEYED_CACHE_CONTROL : UNKEYED_CACHE_CONTROL)
    res.setHeader('Vary', 'Accept-Encoding')
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end()
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    if (/\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) {
      res.setHeader('Content-Encoding', 'gzip')
      return res.end(encoded.gzip)
    }
    return res.end(encoded.json)
  } catch (err) {
    next(err)
  }
}
