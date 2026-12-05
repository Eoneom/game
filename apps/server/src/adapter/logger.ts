import { AppLogger } from '#app/port/logger'
import pino, { Logger } from 'pino'

const TICK_LOG_PATH = 'logs/system-tick.log'

const LOG_LEVELS = [ 'trace', 'debug', 'info', 'warn', 'error', 'fatal' ] as const
type LogLevel = typeof LOG_LEVELS[number]

const DEFAULT_LOG_LEVEL: LogLevel = 'info'

/**
 * Slice 072 §2: the stdout level from `LOG_LEVEL` (`trace` … `fatal`, case-insensitive).
 * Empty or unknown values fall back to `info`.
 */
export const resolveLogLevel = (raw: string | undefined): LogLevel => {
  const value = raw?.trim().toLowerCase()
  return LOG_LEVELS.find(level => level === value) ?? DEFAULT_LOG_LEVEL
}

/** The more verbose of two levels: a root logger must let through what its most verbose stream wants. */
const mostVerbose = (a: LogLevel, b: LogLevel): LogLevel => {
  return LOG_LEVELS.indexOf(a) <= LOG_LEVELS.indexOf(b) ? a : b
}

/**
 * The system tick file keeps every tick line, `debug` included, whatever `LOG_LEVEL` says:
 * it is the dedicated record of the system players, and per-tick lines are `debug` since 072.
 */
const TICK_FILE_LEVEL: LogLevel = 'debug'

let stdout_root: Logger | undefined
let tick_root: Logger | undefined

const getStdoutRoot = (): Logger => {
  if (!stdout_root) {
    stdout_root = pino({ level: resolveLogLevel(process.env.LOG_LEVEL) })
  }
  return stdout_root
}

const getTickRoot = (): Logger => {
  if (!tick_root) {
    const stdout_level = resolveLogLevel(process.env.LOG_LEVEL)
    tick_root = pino(
      { level: mostVerbose(stdout_level, TICK_FILE_LEVEL) },
      pino.multistream([
        {
          level: stdout_level,
          stream: process.stdout
        },
        {
          level: TICK_FILE_LEVEL,
          stream: pino.destination({
            dest: TICK_LOG_PATH,
            mkdir: true,
            sync: true
          })
        }
      ])
    )
  }
  return tick_root
}

const loggerAdapter = (pino_logger?: Logger): AppLogger => {
  const logger = pino_logger ?? getStdoutRoot()

  return {
    error: (message: string, obj?: Record<string, unknown>): void => {
      logger.error(obj, message)
    },
    warn: (message: string, obj?: Record<string, unknown>): void => {
      logger.warn(obj, message)
    },
    info: (message: string, obj?: Record<string, unknown>): void => {
      logger.info(obj, message)
    },
    debug: (message: string, obj?: Record<string, unknown>): void => {
      logger.debug(obj, message)
    },
    child: (args: Record<string, string>): AppLogger => {
      return loggerAdapter(logger.child(args))
    }
  }
}

export const createStdoutLogger = (component: string): AppLogger => {
  return loggerAdapter(getStdoutRoot().child({ component }))
}

export const createTickLogger = (component: string): AppLogger => {
  return loggerAdapter(getTickRoot().child({ component }))
}
