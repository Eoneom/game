import { Factory } from '#adapter/factory'

interface RunCommandOptions {
  /**
   * Slice 072 §2: `true` for commands run on every pulse of a high-frequency job (gathering, ticks),
   * whose « run » line is `debug` so it stays out of the `info` logs.
   */
  pulse?: boolean
}

export async function runCommand<T>(name: string, fn: () => Promise<T>, options: RunCommandOptions = {}): Promise<T> {
  const logger = Factory.getLogger(`app:command:${name}`)
  if (options.pulse) {
    logger.debug('run')
  } else {
    logger.info('run')
  }
  return Factory.runInTransaction(fn)
}
