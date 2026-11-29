import { readFileSync } from 'node:fs'
import path from 'node:path'
import { webDistDir } from '#web/config'

let cached: string | null | undefined

/**
 * The server's own build id (slice 063 `server_version`): `BUILD_ID` when set, else the id the web build wrote to
 * `WEB_DIST_DIR/version.json` (the same commit in the production image), else `null`. Read once.
 */
export function serverBuildId(): string | null {
  if (cached !== undefined) {
    return cached
  }
  cached = readBuildId()
  return cached
}

function readBuildId(): string | null {
  const from_env = (process.env.BUILD_ID ?? '').trim()
  if (from_env) {
    return from_env
  }
  const dist_dir = webDistDir()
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
