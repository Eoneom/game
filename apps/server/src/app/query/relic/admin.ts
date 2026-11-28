import { Factory } from '#adapter/factory'
import type { AdminRelicCopy } from '@eoneom/api-client/src/endpoints/admin/relics'
import { cityView } from '#app/command/relic/shared'
import type { RelicCopyRecord } from '#core/relic/type'

/** One copy for the operator (slice 050 `GET /admin/relics`). */
export async function buildAdminRelicCopy(copy: RelicCopyRecord, at: number): Promise<AdminRelicCopy> {
  const repository = Factory.getRepository()
  const [
    holder,
    city,
    effects,
    study,
  ] = await Promise.all([
    copy.player_id ? repository.player.get(copy.player_id).catch(() => null) : Promise.resolve(null),
    cityView(copy.city_id ?? copy.transit_to_city_id),
    repository.relic.listLiveEffectsByCopy({
      copy_id: copy.id,
      at,
    }),
    repository.relic.getStudyByCopy(copy.id),
  ])
  return {
    id: copy.id,
    relic_code: copy.relic_code,
    relic_name: Factory.getRelicContent().by_code.get(copy.relic_code)?.name ?? copy.relic_code,
    copy_index: copy.copy_index,
    state: copy.state,
    dormant: copy.dormant,
    holder: holder
      ? {
        id: holder.id,
        name: holder.name,
      }
      : null,
    city,
    acquired_at: copy.acquired_at,
    acquired_via: copy.acquired_via,
    cooldowns: copy.cooldowns,
    rebuild_finishes_at: copy.rebuild_finishes_at,
    transit_arrive_at: copy.transit_arrive_at,
    active_effects: effects.map(effect => ({
      power_id: effect.power_id,
      ends_at: effect.ends_at,
    })),
    study: study
      ? {
        kind: study.kind,
        finishes_at: study.finishes_at,
      }
      : null,
  }
}

/** All the copies of the world (18 in the first release). */
export async function listAdminRelics({ at }: { at: number }): Promise<AdminRelicCopy[]> {
  const copies = await Factory.getRepository().relic.listCopies()
  return Promise.all(copies.map(copy => buildAdminRelicCopy(copy, at)))
}
