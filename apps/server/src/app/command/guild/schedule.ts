import { Factory } from '#adapter/factory'
import {
  fadeGuildBoosts,
  tickGuilds,
} from '#app/command/guild/tick'
import { objectivePeriod } from '#core/objective/period'
import { gameTimeScale } from '#shared/game-time-scale'

/** The board sweep runs every minute of real time, faster under `GAME_TIME_SCALE` (at least every 5 s). */
const GUILD_TICK_INTERVAL_MS = Math.max(5_000, Math.round(60_000 / Math.max(1, gameTimeScale)))

/** Job `guild.tick`: deadlines, expiries and stay services, then the next sweep. */
export async function runGuildTick({ at }: { at: number }): Promise<void> {
  try {
    await tickGuilds({ at })
  } catch (err) {
    Factory.getLogger('app:command:guild:tick').error('guild tick failed', { err })
  } finally {
    await Factory.getJobQueue().scheduleGuildTick({ execute_at: at + GUILD_TICK_INTERVAL_MS })
  }
}

/** The next 04:00 Europe/Paris after `at` (the 052 reset time; real time, not `GAME_TIME_SCALE`). */
export const nextGuildFadeAt = (at: number): number => objectivePeriod({
  at,
  kind: 'daily',
}).end

/** Job `guild.boost-fade` (§4): every boost loses one step, then the next fade is scheduled for 04:00 tomorrow. */
export async function runGuildBoostFade({ at }: { at: number }): Promise<void> {
  try {
    await fadeGuildBoosts({ at })
  } catch (err) {
    Factory.getLogger('app:command:guild:fade').error('guild boost fade failed', { err })
  } finally {
    await Factory.getJobQueue().scheduleGuildBoostFade({ execute_at: nextGuildFadeAt(at + 1_000) })
  }
}
