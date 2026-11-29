import { Factory } from '#adapter/factory'
import {
  ObjectiveValues,
  StateMetric
} from '#core/objective/condition'
import {
  battleCounterValue,
  BATTLE_COUNTER_CODES,
  CounterCode,
  isBattleCounter,
  isStoredCounter
} from '#core/objective/counter'
import {
  TroopRole,
  troop_role
} from '#core/troop/constant/role'
import { TroopCode } from '#core/troop/constant/code'
import { OutpostType } from '#core/outpost/constant/type'

const GATHERER_ROLES = new Set<TroopRole>([
  TroopRole.CULTIVATOR,
  TroopRole.SALVAGER,
])

/**
 * Reads what an evaluation needs (slice 052): stored counters in one query, the battle record (slice 054) only when a
 * battle code is referenced, and only the state metric families referenced, one query per family.
 */
export class ObjectiveStateQuery {
  async load({
    player_id,
    counters,
    metrics,
  }: {
    player_id: string
    counters: CounterCode[]
    metrics: StateMetric[]
  }): Promise<ObjectiveValues> {
    const values: ObjectiveValues = {
      counters: {},
      metrics: {},
    }
    const repository = Factory.getRepository()

    if (counters.some(isStoredCounter)) {
      const stored = await repository.player_counter.listByPlayer({ player_id })
      for (const code of counters) {
        if (isStoredCounter(code)) {
          values.counters[code] = stored[code] ?? 0
        }
      }
    }

    if (counters.some(isBattleCounter)) {
      const record = await Factory.getBattleRecordPort().get({ player_id })
      for (const code of BATTLE_COUNTER_CODES) {
        values.counters[code] = battleCounterValue(record, code)
      }
    }

    const wanted = new Set(metrics)
    const families = new Set(metrics.map(metric => metric.startsWith('story:') ? metric : metric.split(':')[0]))

    if (families.has('building_level')) {
      const levels = await repository.building.getMaxLevelsForPlayer({ player_id })
      for (const [
        code,
        level 
      ] of Object.entries(levels)) {
        values.metrics[`building_level:${code}` as StateMetric] = level
      }
    }

    if (families.has('technology_level')) {
      const technologies = await repository.technology.list({ player_id })
      for (const technology of technologies) {
        values.metrics[`technology_level:${technology.code}`] = technology.level
      }
    }

    if (families.has('troops_owned')) {
      const counts = await repository.troop.sumCountsByCodeForPlayer({ player_id })
      const by_role: Partial<Record<TroopRole, number>> = {}
      for (const [
        code,
        count 
      ] of Object.entries(counts)) {
        const role = troop_role[code as TroopCode]
        if (role) {
          by_role[role] = (by_role[role] ?? 0) + (count ?? 0)
        }
      }
      for (const role of Object.values(TroopRole)) {
        values.metrics[`troops_owned:${role}`] = by_role[role] ?? 0
      }
    }

    if (families.has('cities_owned')) {
      values.metrics.cities_owned = await repository.city.count({ player_id })
    }

    if (families.has('outposts_owned')) {
      values.metrics.outposts_owned = await repository.outpost.countForPlayer({ player_id })
    }

    if (families.has('outposts_worked')) {
      values.metrics.outposts_worked = await this.countWorkedOutposts(player_id)
    }

    if (families.has('in_guild')) {
      values.metrics.in_guild = (await Factory.getGuildPort().membershipOf({ player_id }))?.guild_code ? 1 : 0
    }
    if (families.has('in_alliance')) {
      values.metrics.in_alliance = await repository.alliance.findMembership(player_id) ? 1 : 0
    }

    const story = Factory.getStoryStatePort()
    for (const metric of wanted) {
      if (!metric.startsWith('story:')) {
        continue
      }
      const [
        , kind,
        ...rest
      ] = metric.split(':')
      const code = rest.join(':')
      if (kind === 'has_fragment') {
        values.metrics[metric] = await story.hasFragment({
          player_id,
          fragment_id: code,
        }) ? 1 : 0
      } else if (kind === 'site_visited') {
        values.metrics[metric] = await story.hasVisitedSite({
          player_id,
          site_code: code,
        }) ? 1 : 0
      } else if (kind === 'fragment_count') {
        values.metrics[metric] = await story.fragmentCount({
          player_id,
          arc: code,
        })
      } else if (kind === 'holds_relic') {
        values.metrics[metric] = await story.holdsRelic({
          player_id,
          relic_code: code,
        }) ? 1 : 0
      }
    }

    return values
  }

  /** Permanent outposts where the player has at least one cultivator or salvager stationed (Guide, slice 052). */
  private async countWorkedOutposts(player_id: string): Promise<number> {
    const repository = Factory.getRepository()
    const outposts = (await repository.outpost.list({ player_id })).filter(outpost => outpost.type === OutpostType.PERMANENT)
    const worked = await Promise.all(outposts.map(async outpost => {
      const troops = await repository.troop.listInCell({
        cell_id: outpost.cell_id,
        player_id,
      })
      return troops.some(troop => troop.count > 0 && GATHERER_ROLES.has(troop_role[troop.code]))
    }))
    return worked.filter(Boolean).length
  }
}
