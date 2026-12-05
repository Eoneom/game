import { readFileSync } from 'node:fs'
import path from 'node:path'

let cached: string | null | undefined

/**
 * The server's own build id (slice 063 `server_version`): `BUILD_ID` when set, else the id the web build wrote to
 * `version.json` in the served web app folder `dist_dir` (the same commit in the production image), else `null`. Read
 * once. The caller passes the folder (`webDistDir()`), so this adapter does not reach into `web/` (slice 073).
 */
export function serverBuildId(dist_dir: string | null): string | null {
  if (cached !== undefined) {
    return cached
  }
  cached = readBuildId(dist_dir)
  return cached
}

function readBuildId(dist_dir: string | null): string | null {
  const from_env = (process.env.BUILD_ID ?? '').trim()
  if (from_env) {
    return from_env
  }
  if (!dist_dir) {
    return null
  }
  try {
    const parsed = JSON.parse(readFileSync(path.join(dist_dir, 'version.json'), 'utf8')) as { id?: unknown }
    return typeof parsed.id === 'string' && parsed.id.trim() ? parsed.id.trim() : null
  } catch {
    return null
  }
}

/** Tests only. */
export function resetServerBuildIdCache(): void {
  cached = undefined
}
