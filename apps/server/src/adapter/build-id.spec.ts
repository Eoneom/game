import {
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  resetServerBuildIdCache,
  serverBuildId,
} from './build-id'

/** Slice 063 `server_version`; slice 073: the web dist folder comes from the caller. */
describe('serverBuildId', () => {
  let dir: string

  beforeEach(() => {
    delete process.env.BUILD_ID
    resetServerBuildIdCache()
    dir = mkdtempSync(path.join(tmpdir(), 'eoneom-build-id-'))
  })

  afterEach(() => {
    delete process.env.BUILD_ID
    resetServerBuildIdCache()
    rmSync(dir, {
      recursive: true,
      force: true
    })
  })

  it('prefers BUILD_ID', () => {
    process.env.BUILD_ID = ' env-build '
    writeFileSync(path.join(dir, 'version.json'), JSON.stringify({ id: 'dist-build' }))

    expect(serverBuildId(dir)).toBe('env-build')
  })

  it('reads version.json in the given web dist folder', () => {
    writeFileSync(path.join(dir, 'version.json'), JSON.stringify({ id: 'dist-build' }))

    expect(serverBuildId(dir)).toBe('dist-build')
  })

  it('answers null without a folder, a file or an id', () => {
    expect(serverBuildId(null)).toBeNull()
    resetServerBuildIdCache()
    expect(serverBuildId(dir)).toBeNull()
    resetServerBuildIdCache()
    writeFileSync(path.join(dir, 'version.json'), JSON.stringify({ id: '' }))
    expect(serverBuildId(dir)).toBeNull()
  })

  it('reads once', () => {
    writeFileSync(path.join(dir, 'version.json'), JSON.stringify({ id: 'first' }))
    expect(serverBuildId(dir)).toBe('first')
    writeFileSync(path.join(dir, 'version.json'), JSON.stringify({ id: 'second' }))

    expect(serverBuildId(dir)).toBe('first')
  })
})
