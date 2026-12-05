import type { RelicCode } from '#core/journal/constant/arc'
import type {
  RelicCopyRecord,
  RelicEffectRecord,
  RelicKnowledgeRecord,
  RelicStudyRecord,
} from '#core/relic/type'

/** Relic copies, running effects, studies and per-player knowledge (slice 050). */
export type RelicRepository = {
  listCopies(): Promise<RelicCopyRecord[]>
  /** Every copy the player has, whatever its state but `unclaimed`. */
  listByPlayer(query: { player_id: string }): Promise<RelicCopyRecord[]>
  /** `listByPlayer` for several players in one query, in the same order per player (slice 072). */
  listByPlayerIds(player_ids: string[]): Promise<RelicCopyRecord[]>
  /** Copies held or reserved in a city. */
  listByCity(query: { city_id: string }): Promise<RelicCopyRecord[]>
  getById(copy_id: string): Promise<RelicCopyRecord | null>
  getForUpdate(copy_id: string): Promise<RelicCopyRecord | null>
  /** Locks the player's copies (limit checks under concurrency). */
  lockByPlayer(query: { player_id: string }): Promise<RelicCopyRecord[]>
  /** Locks the copies held or reserved in a city (capture). */
  lockByCity(query: { city_id: string }): Promise<RelicCopyRecord[]>
  /** `SELECT … WHERE state = 'unclaimed' ORDER BY copy_index LIMIT 1 FOR UPDATE SKIP LOCKED`. */
  claimUnclaimed(query: { relic_code: RelicCode }): Promise<RelicCopyRecord | null>
  /** Inserts the missing `(relic_code, copy_index)` rows; returns how many were created. */
  insertMissingCopies(rows: Pick<RelicCopyRecord, 'relic_code' | 'copy_index' | 'dormant'>[]): Promise<number>
  update(copy: RelicCopyRecord): Promise<void>

  createEffect(effect: RelicEffectRecord): Promise<void>
  /** Effects with `ends_at > at` of a player. */
  listLiveEffects(query: { player_id: string, at: number }): Promise<RelicEffectRecord[]>
  listLiveEffectsByPlayerIds(query: { player_ids: string[], at: number }): Promise<RelicEffectRecord[]>
  listLiveEffectsByCopy(query: { copy_id: string, at: number }): Promise<RelicEffectRecord[]>
  getEffect(effect_id: string): Promise<RelicEffectRecord | null>
  /** Ends a copy's running effects (change of hands, dispersal, admin reset). */
  deleteEffectsByCopy(copy_id: string): Promise<void>

  listKnowledge(query: { player_id: string }): Promise<RelicKnowledgeRecord[]>
  listKnowledgeByPlayerIds(player_ids: string[]): Promise<RelicKnowledgeRecord[]>
  /** `false` when already known. */
  addKnowledge(record: RelicKnowledgeRecord): Promise<boolean>
  listSeen(query: { player_id: string }): Promise<RelicCode[]>
  addSeen(record: { player_id: string, relic_code: RelicCode, seen_at: number }): Promise<void>

  createStudy(study: RelicStudyRecord): Promise<void>
  getStudyById(study_id: string): Promise<RelicStudyRecord | null>
  getStudyByCity(city_id: string): Promise<RelicStudyRecord | null>
  getStudyByCopy(copy_id: string): Promise<RelicStudyRecord | null>
  listStudies(): Promise<RelicStudyRecord[]>
  deleteStudy(study_id: string): Promise<void>

  hasFiredWorldTrigger(query: { copy_id: string, power_id: string, player_id: string }): Promise<boolean>
  recordWorldTrigger(record: { copy_id: string, power_id: string, player_id: string, fired_at: number }): Promise<void>
}
