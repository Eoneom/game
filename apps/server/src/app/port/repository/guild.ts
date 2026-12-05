import type { FactionCode } from '#core/faction/constant/code'
import type {
  GuildCode,
  GuildJobStatus,
  GuildServiceCode,
} from '#core/guild/constant/code'
import type {
  GuildJob,
  GuildMembership,
} from '#core/guild/type'

export interface GuildJobFilter {
  faction_code?: FactionCode
  guild_code?: GuildCode
  statuses?: GuildJobStatus[]
  requester_id?: string
  taker_id?: string
  service_codes?: GuildServiceCode[]
  limit?: number
}

/** Guild memberships, board jobs and guild reports (slice 056). */
export interface GuildRepository {
  getMembership(player_id: string): Promise<GuildMembership>
  /** Memberships of these players in one query (gathering pulse, slice 072); unknown ids are left out. */
  listMemberships(player_ids: string[]): Promise<GuildMembership[]>
  saveMembership(membership: GuildMembership): Promise<void>
  listMembers(filter: { faction_code?: FactionCode, guild_code?: GuildCode }): Promise<GuildMembership[]>
  /** One step off every boost above zero (`guild.boost-fade`); returns the members whose boost changed. */
  fadeBoosts(): Promise<{ player_id: string, boost_steps: number }[]>

  createJob(job: GuildJob): Promise<void>
  saveJob(job: GuildJob): Promise<void>
  /** Locks the row inside the current transaction. */
  getJob(id: string): Promise<GuildJob>
  listJobs(filter: GuildJobFilter): Promise<GuildJob[]>
  countJobs(filter: GuildJobFilter): Promise<number>
  /** Taken jobs whose deadline passed and open jobs posted before `expired_before`. */
  listDue(args: { at: number, expired_before: number }): Promise<GuildJob[]>

  /** Site events of a player on a site (« Fouilleur »: a second visit of a public site). */
  countExpeditions(args: { site_id: string, player_id: string }): Promise<number>

  /** « Surélévation » state of a city's buildings. */
  listRaisedCodes(city_id: string): Promise<string[]>
  setRaised(args: { city_id: string, code: string }): Promise<void>

  /** « Tracer une route »: adds the road flag to the cells and bumps `world.road_revision`. */
  layRoad(args: { cell_ids: string[], road_flag: number }): Promise<number>
  getRoadRevision(): Promise<number>

}
