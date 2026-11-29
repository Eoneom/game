import { purgeExpiredSessions } from './purge'
import { Factory } from '#adapter/factory'
import { Repository } from '#app/port/repository/generic'
import { JobQueue } from '#app/port/job-queue'
import {
  SESSION_IDLE_LIFETIME_MS, SESSION_PURGE_INTERVAL_MS
} from '#core/auth/constant'

describe('purgeExpiredSessions (slice 062)', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('deletes expired and idle sessions, then plans the next run a day later', async () => {
    vi.useFakeTimers({ now: 5_000_000_000_000 })
    const deleteExpired = vi.fn().mockResolvedValue(3)
    const scheduleSessionPurge = vi.fn().mockResolvedValue('job')
    vi.spyOn(Factory, 'getRepository').mockReturnValue({ auth: { deleteExpired } } as unknown as Repository)
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({ scheduleSessionPurge } as unknown as JobQueue)

    await purgeExpiredSessions()

    expect(deleteExpired).toHaveBeenCalledWith({
      at: 5_000_000_000_000,
      idle_before: 5_000_000_000_000 - SESSION_IDLE_LIFETIME_MS
    })
    expect(scheduleSessionPurge).toHaveBeenCalledWith({ execute_at: 5_000_000_000_000 + SESSION_PURGE_INTERVAL_MS })
  })
})
