import { Factory } from '#adapter/factory'
import type { ArrivalMap } from '#core/world/fog/report'
import { finishExpedition } from '#app/command/expedition/finish'
import { loadStoryContext } from '#app/command/expedition/story'
import { AppService } from '#app/service'
import type { SiteEventDefinition } from '#content/exploration/schema'
import { surfacingEventId } from '#content/exploration/index'
import {
  SITE_EVENT_CHOICE_TIMEOUT_MS,
  SITE_EVENT_VARIETY,
} from '#core/expedition/constant/rules'
import {
  defaultChoiceFor,
  drawSiteEvent,
} from '#core/expedition/draw'
import {
  pickOutcome,
  resolveOutcome,
} from '#core/expedition/effects'
import { buildTroopProfile } from '#core/expedition/profile'
import { createSeededRandom } from '#core/expedition/random'
import type { SiteEventRecord } from '#core/expedition/record'
import type { ReportExpeditionMetadata } from '#core/expedition/report'
import { AppEvent } from '#core/events'
import type { PlayerEntity } from '#core/player/entity'
import { SiteService } from '#core/site/service'
import type { Site } from '#core/site/type'
import type { TroopEntity } from '#core/troop/entity'
import type { MovementEntity } from '#core/troop/movement/entity'
import { id } from '#shared/identification'

/** The candidate events of a site: its type's pool, or the authored step / dig event of a private site. */
const siteEventCandidates = (site: Site): SiteEventDefinition[] => {
  const content = Factory.getExplorationContent()
  if (site.kind === 'public') {
    return content.events_by_type.get(site.type) ?? []
  }
  if (site.kind === 'surfacing') {
    // « Résurgence » (slice 050): the relic chain's dig event, guardians included, without the chain fragment.
    const dig_event = [ ...content.chains.values() ].find(chain => chain.relic === site.relic_code)?.dig_event
    const variant = dig_event ? content.events.get(surfacingEventId(dig_event.id)) : undefined
    return variant ? [ variant ] : []
  }
  const chain = site.chain_id ? content.chains.get(site.chain_id) : undefined
  if (!chain) {
    return []
  }
  if (site.kind === 'dig') {
    return chain.dig_event ? [ chain.dig_event ] : []
  }
  const step = chain.steps.find(candidate => candidate.step === site.chain_step)
  return step?.event ? [ step.event ] : []
}

/**
 * An expedition reaches a site visible to its owner (slice 049 « Arrival » step 5), in the explore transaction: one
 * visit consumed (public), event drawn with a fresh seed, `site_event` pending until a choice or the 6 h timeout,
 * movement kept with `site_event_id` and no return trip. `false` when no event can be drawn (plain explore).
 */
export async function arriveAtSite({
  owner,
  movement,
  site,
  troops,
  arrived_at,
  map = null,
}: {
  owner: PlayerEntity
  movement: MovementEntity
  site: Site
  troops: TroopEntity[]
  arrived_at: number
  /** What the arrival mapped (slice 064), kept for the report written at resolution. */
  map?: ArrivalMap | null
}): Promise<boolean> {
  const repository = Factory.getRepository()
  const content = Factory.getExplorationContent()
  const random = Factory.getRandomSource()

  const candidates = siteEventCandidates(site)
  if (candidates.length === 0) {
    return false
  }
  const [
    story,
    logistics,
    recent_event_ids,
  ] = await Promise.all([
    loadStoryContext({
      player_id: owner.id,
      faction_code: owner.faction_code,
    }),
    AppService.getLogisticsModifier({ player_id: owner.id }),
    site.kind === 'public'
      ? repository.site_event.listRecentEventIds({
        player_id: owner.id,
        site_type: site.type,
        limit: SITE_EVENT_VARIETY,
      })
      : Promise.resolve([]),
  ])
  const profile = buildTroopProfile({
    troops: troops.map(troop => ({
      code: troop.code,
      count: troop.count,
    })),
    carrier_capacity_multiplier: logistics.transport_capacity,
  })
  if (map) {
    profile.arrival_map = map
  }
  const context = {
    story,
    profile,
  }
  const seed = random.seed()
  const event = drawSiteEvent({
    candidates,
    context,
    recent_event_ids,
    random: createSeededRandom(seed, 'draw'),
  })
  if (!event) {
    return false
  }

  if (site.kind === 'public') {
    const visits_left = Math.max(0, (site.visits_left ?? 1) - 1)
    await repository.site.addVisit({
      site_id: site.id,
      player_id: owner.id,
      at: arrived_at,
    })
    await repository.site.update({
      ...site,
      visits_left,
      depleted_at: visits_left === 0 ? arrived_at : site.depleted_at,
    })
    if (visits_left === 0) {
      Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.WorldSitesUpdated, {}))
    }
  }

  const default_choice = defaultChoiceFor({
    event,
    stance: movement.site_stance ?? 'careful',
    context,
  })
  const snapshot = SiteService.snapshot(site, content)
  const record: SiteEventRecord = {
    id: id(),
    player_id: owner.id,
    site_id: site.id,
    site: snapshot,
    movement_id: movement.id,
    event_id: event.id,
    seed,
    profile,
    status: 'pending',
    default_choice_id: default_choice.id,
    choice_id: null,
    choice_by: null,
    outcome: null,
    created_at: arrived_at,
    expires_at: arrived_at + SITE_EVENT_CHOICE_TIMEOUT_MS,
    resolved_at: null,
  }
  await repository.site_event.create(record)
  await repository.movement.updateOne(movement.withSiteEvent(record.id))
  await Factory.getJobQueue().scheduleSiteEventExpire({
    site_event_id: record.id,
    execute_at: record.expires_at,
  })
  await Factory.getObjectiveRecorder().count({
    player_id: owner.id,
    counter: 'sites_explored',
  })
  Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.ExpeditionEventPending, {
    player_id: owner.id,
    site_event_id: record.id,
    site_name: snapshot.name,
    coordinates: snapshot.coordinates,
    expires_at: record.expires_at,
  }))
  return true
}

/** A random trouvaille among the authored ones; `null` when the content has none. */
export const findTrouvaille = (): SiteEventDefinition | null => {
  const pool = Factory.getExplorationContent().events_by_type.get('trouvaille') ?? []
  if (pool.length === 0) {
    return null
  }
  const total = pool.reduce((sum, event) => sum + event.weight, 0)
  let roll = Factory.getRandomSource().next() * total
  for (const event of pool) {
    roll -= event.weight
    if (roll < 0) {
      return event
    }
  }
  return pool[pool.length - 1]
}

/**
 * A plain explore found a trouvaille (slice 049 « Trouvailles »): resolved at once with the effect engine, an
 * `expedition` report instead of the `exploration` one, and the troops head home.
 */
export async function resolveTrouvaille({
  owner,
  movement,
  event,
  troops,
  arrived_at,
  wreckage_seen,
  map = null,
}: {
  owner: PlayerEntity
  movement: MovementEntity
  event: SiteEventDefinition
  troops: TroopEntity[]
  arrived_at: number
  wreckage_seen: ReportExpeditionMetadata['wreckage_seen']
  map?: ArrivalMap | null
}): Promise<{ base_movement: MovementEntity | null, base_arrive_at: number | null }> {
  const content = Factory.getExplorationContent()
  const seed = Factory.getRandomSource().seed()
  const [
    story,
    logistics,
    combat_modifiers,
  ] = await Promise.all([
    loadStoryContext({
      player_id: owner.id,
      faction_code: owner.faction_code,
    }),
    AppService.getLogisticsModifier({ player_id: owner.id }),
    AppService.getCombatModifiers({ player_id: owner.id }),
  ])
  const troop_counts = troops.map(troop => ({
    code: troop.code,
    count: troop.count,
  }))
  const profile = buildTroopProfile({
    troops: troop_counts,
    carrier_capacity_multiplier: logistics.transport_capacity,
  })
  const choice = event.choices[0]
  const random = createSeededRandom(seed, `choice:${choice.id}`)
  const outcome = pickOutcome(choice.outcomes, random)
  const plan = outcome
    ? resolveOutcome({
      outcome,
      troops: troop_counts,
      env: {
        content,
        story,
        profile,
        faction_code: owner.faction_code,
        tier: null,
        combat_modifiers,
        random,
      },
    })
    : null
  const result = await finishExpedition({
    player_id: owner.id,
    movement,
    site: null,
    snapshot: null,
    event,
    choice,
    choice_by: null,
    outcome,
    plan,
    story,
    seed,
    // No `site_event` row for a trouvaille: the report only needs an id.
    site_event_id: id(),
    at: arrived_at,
    wreckage_seen,
    note: null,
    outcome_text: outcome?.text ?? '',
    map,
  })
  return {
    base_movement: result.base_movement,
    base_arrive_at: result.base_arrive_at,
  }
}

/**
 * An expedition whose site is gone, already searched or has no playable event: a plain explore with a note in an
 * `expedition` report (no visit consumed), troops home.
 */
export async function resolveWithoutEvent({
  owner,
  movement,
  site,
  arrived_at,
  wreckage_seen,
  note,
  map = null,
}: {
  owner: PlayerEntity
  movement: MovementEntity
  site: Site | null
  arrived_at: number
  wreckage_seen: ReportExpeditionMetadata['wreckage_seen']
  note: string
  map?: ArrivalMap | null
}): Promise<{ base_movement: MovementEntity | null, base_arrive_at: number | null }> {
  const content = Factory.getExplorationContent()
  const snapshot = site ? SiteService.snapshot(site, content) : null
  const result = await finishExpedition({
    player_id: owner.id,
    movement,
    site: null,
    snapshot,
    event: null,
    choice: null,
    choice_by: null,
    outcome: null,
    plan: null,
    story: null,
    seed: 0,
    site_event_id: id(),
    at: arrived_at,
    wreckage_seen,
    note,
    outcome_text: note,
    map,
  })
  return {
    base_movement: result.base_movement,
    base_arrive_at: result.base_arrive_at,
  }
}
