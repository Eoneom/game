import {
  NextFunction, Request, Response
} from 'express'
import { gzipSync } from 'zlib'
import { WorldTerrainQuery } from '#query/world/terrain'
import { getPlayerIdFromContext } from '#web/helpers'

/**
 * The terrain is per viewer since slice 064: the browser revalidates with the ETag (world key and the viewer's
 * knowledge key), a 304 until a reveal, a join or a leave changes the map. No year-long cache any more.
 */
const CACHE_CONTROL = 'private, no-cache'

/** Encoded documents per ETag, most recently used last: a map shared by allies is encoded once. */
const TERRAIN_LRU_SIZE = 256
const encoded = new Map<string, { json: Buffer, gzip: Buffer }>()

const remember = (key: string, value: { json: Buffer, gzip: Buffer }) => {
  encoded.delete(key)
  encoded.set(key, value)
  while (encoded.size > TERRAIN_LRU_SIZE) {
    const oldest = encoded.keys().next().value
    if (oldest === undefined) {
      break
    }
    encoded.delete(oldest)
  }
}

/** Forget the encoded documents (tests). */
export const resetTerrainCache = (): void => {
  encoded.clear()
}

/** `GET /world/terrain`: one JSON document per viewer knowledge, gzip-compressed once, in an LRU of 256. */
export const worldTerrainHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    const {
      key,
      load,
    } = await new WorldTerrainQuery().run({ player_id })
    const etag = `"${key}"`
    res.setHeader('ETag', etag)
    res.setHeader('Cache-Control', CACHE_CONTROL)
    res.setHeader('Vary', 'Accept-Encoding')
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end()
    }
    let document = encoded.get(key)
    if (!document) {
      const json = Buffer.from(JSON.stringify({
        status: 'ok',
        data: await load(),
      }))
      document = {
        json,
        gzip: gzipSync(json),
      }
    }
    remember(key, document)
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    if (/\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) {
      res.setHeader('Content-Encoding', 'gzip')
      return res.end(document.gzip)
    }
    return res.end(document.json)
  } catch (err) {
    next(err)
  }
}
