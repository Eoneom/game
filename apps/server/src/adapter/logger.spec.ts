import { resolveLogLevel } from '#adapter/logger'

describe('resolveLogLevel (slice 072 §2)', () => {
  it('defaults to info', () => {
    expect(resolveLogLevel(undefined)).toBe('info')
    expect(resolveLogLevel('')).toBe('info')
    expect(resolveLogLevel('  ')).toBe('info')
  })

  it('accepts every pino level from trace to fatal, case-insensitive', () => {
    expect(resolveLogLevel('trace')).toBe('trace')
    expect(resolveLogLevel('debug')).toBe('debug')
    expect(resolveLogLevel('info')).toBe('info')
    expect(resolveLogLevel('warn')).toBe('warn')
    expect(resolveLogLevel('error')).toBe('error')
    expect(resolveLogLevel('fatal')).toBe('fatal')
    expect(resolveLogLevel(' DEBUG ')).toBe('debug')
  })

  it('falls back to info on an unknown value', () => {
    expect(resolveLogLevel('verbose')).toBe('info')
    expect(resolveLogLevel('silent')).toBe('info')
  })
})

describe('LOG_LEVEL on the loggers (slice 072 §2)', () => {
  const original = process.env.LOG_LEVEL

  type PinoOptions = { level: string }
  type Stream = { level: string, stream: unknown }

  /** Reloads the logger module with a recording pino, under the given `LOG_LEVEL`. */
  const loadWith = async (log_level: string | undefined) => {
    if (log_level === undefined) {
      delete process.env.LOG_LEVEL
    } else {
      process.env.LOG_LEVEL = log_level
    }
    const roots: { options: PinoOptions, streams?: Stream[] }[] = []
    const lines: { level: string, message: string }[] = []
    vi.resetModules()
    vi.doMock('pino', () => {
      const makeLogger = (): unknown => ({
        child: () => makeLogger(),
        error: (_obj: unknown, message: string) => lines.push({
          level: 'error',
          message,
        }),
        warn: (_obj: unknown, message: string) => lines.push({
          level: 'warn',
          message,
        }),
        info: (_obj: unknown, message: string) => lines.push({
          level: 'info',
          message,
        }),
        debug: (_obj: unknown, message: string) => lines.push({
          level: 'debug',
          message,
        }),
      })
      const pino = (options: PinoOptions, streams?: Stream[]) => {
        roots.push({
          options,
          streams,
        })
        return makeLogger()
      }
      pino.multistream = (streams: Stream[]) => streams
      pino.destination = () => ({ file: true })
      return { default: pino }
    })
    const module = await import('#adapter/logger')
    return {
      module,
      roots,
      lines,
    }
  }

  afterEach(() => {
    vi.doUnmock('pino')
    vi.resetModules()
    if (original === undefined) {
      delete process.env.LOG_LEVEL
    } else {
      process.env.LOG_LEVEL = original
    }
  })

  it('creates the stdout logger at info by default', async () => {
    const {
      module,
      roots,
    } = await loadWith(undefined)
    module.createStdoutLogger('test')
    expect(roots).toHaveLength(1)
    expect(roots[0].options.level).toBe('info')
  })

  it('honours LOG_LEVEL for stdout', async () => {
    const {
      module,
      roots,
    } = await loadWith('warn')
    module.createStdoutLogger('test')
    expect(roots[0].options.level).toBe('warn')
  })

  it('keeps every line in the system tick file while stdout follows LOG_LEVEL', async () => {
    const {
      module,
      roots,
    } = await loadWith('info')
    module.createTickLogger('test')
    expect(roots).toHaveLength(1)
    expect(roots[0].options.level).toBe('debug')
    const streams = roots[0].streams ?? []
    expect(streams.map(stream => stream.level)).toEqual([ 'info', 'debug' ])
    expect(streams[0].stream).toBe(process.stdout)
  })

  it('opens the tick root at trace when LOG_LEVEL asks for more than the file', async () => {
    const {
      module,
      roots,
    } = await loadWith('trace')
    module.createTickLogger('test')
    expect(roots[0].options.level).toBe('trace')
  })

  it('still writes errors through the adapter', async () => {
    const {
      module,
      lines,
    } = await loadWith('info')
    const logger = module.createStdoutLogger('test')
    logger.error('boom', { err: new Error('boom') })
    expect(lines).toEqual([ {
      level: 'error',
      message: 'boom',
    } ])
  })
})
