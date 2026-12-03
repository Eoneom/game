import { Factory } from '#adapter/factory'
import { applyStoryChanges } from '#app/command/journal/grant'
import { createReturnBaseTrip } from '#app/command/troop/movement/shared'
import { AppService } from '#app/service'
import { discCells } from '#core/world/fog/vision'
import type {
  ArrivalMap,
  ReportMap,
} from '#core/world/fog/report'
import type {
  ChoiceDefinition,
  OutcomeDefinition,
  SiteEventDefinition,
} from '#content/exploration/schema'
import { ReportFactory } from '#core/communication/report/factory'
import { ReportType } from '#core/communication/value/report-type'
import {
  capCarriedResources,
  type ResolutionPlan,
} from '#core/expedition/effects'
import type { ChoiceBy } from '#core/expedition/record'
import type { ReportExpeditionMetadata } from '#core/expedition/report'
import type { StoryContext } from '#core/expedition/type'
import { SiteService } from '#core/site/service'
import { RelicModifiers } from '#core/relic/modifiers'
import { DIGGER_HAUL_BONUS } from '#core/guild/constant/rules'
import { TroopCode } from '#core/troop/constant/code'
import type {
  Site,
  SiteSnapshot,
} from '#core/site/type'
import { TroopEntity } from '#core/troop/entity'
import { MovementEntity } from '#core/troop/movement/entity'
import { TroopService } from '#core/troop/service'
import type { TroopCount } from '#core/troop/type'
import { WreckageSource } from '#core/wreckage/type'
import type { Coordinates } from '#core/world/value/coordinates'
import { AppEvent } from '#core/events'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import { id } from '#shared/identification'

interface FinishExpeditionResult {
  report_id: string
  outcome_id: string | null
  base_movement: MovementEntity | null
  base_arrive_at: number | null
  outcome_text: string
}

/** Slice 051 §6: a dig with no copy left still completes the story; the consolation is given once per dig site. */
const DIG_CONSOLATION = {
  plasma: 500,
  water: 100,
}
const DIG_NONE_LEFT_TEXT = 'Quelqu\'un est passé avant vous. Il ne reste que l\'empreinte.'
const DIG_BLOCKED_TEXT = 'Vos troupes laissent la relique où elle est\u202f: vous en possédez déjà une semblable, ou autant que vous pouvez en garder.'
const DIG_BLOCKED_SURFACING_TEXT = 'Vous ne pouvez pas porter cette relique.'

const EMPTY = () => ({
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
})

/** Cells of the Manhattan disc of `radius` around a point. */
/**
 * Writes a resolved outcome (slice 049 « Resolving a choice » steps 3–5), shared by choices, timeouts, trouvailles and
 * dropped events: story changes, revealed area, site depletion, relic dig, troops (losses and recruits), the
 * `expedition` report and the return trip with what the troops can carry (`schedule: 'always'`). When every unit
 * died the movement is deleted. Runs in the caller's transaction.
 */
export async function finishExpedition({
  player_id,
  movement,
  site,
  snapshot,
  event,
  choice,
  choice_by,
  outcome,
  plan,
  story,
  seed,
  site_event_id,
  at,
  wreckage_seen,
  note,
  outcome_text,
  map = null,
}: {
  player_id: string
  movement: MovementEntity
  /** The live site row (locked), when it still exists. */
  site: Site | null
  snapshot: SiteSnapshot | null
  event: SiteEventDefinition | null
  choice: ChoiceDefinition | null
  choice_by: ChoiceBy | null
  outcome: OutcomeDefinition | null
  plan: ResolutionPlan | null
  story: StoryContext | null
  seed: number
  site_event_id: string
  at: number
  wreckage_seen: ReportExpeditionMetadata['wreckage_seen']
  note: string | null
  outcome_text: string
  /** What the explore arrival mapped (slice 064): the report's map block. */
  map?: ArrivalMap | null
}): Promise<FinishExpeditionResult> {
  const repository = Factory.getRepository()
  const content = Factory.getExplorationContent()
  const event_bus = Factory.getEventBus()
  const origin = snapshot?.coordinates ?? movement.destination

  // Story: fragments, chain progress and revealed private sites.
  const applied = plan && story
    ? await applyStoryChanges({
      player_id,
      story,
      fragments: plan.fragments,
      reveal_sites: plan.reveal_sites,
      completed_chains: plan.completed_chains,
      origin,
      seed,
      site_event_id,
      at,
    })
    : {
      fragments: [],
      revealed_sites: [],
    }

  // « Du haut de la tour, vous voyez loin. »
  let revealed_cells = 0
  if (plan && plan.reveal_area_radius > 0) {
    const cells = discCells(origin, plan.reveal_area_radius)
    await Factory.getFogPort().reveal({
      player_id,
      cells,
      at,
      source: 'expedition',
      wreckage: WreckageSource.EXPLORATION,
    })
    revealed_cells = cells.length
  }

  // Depletion of a public site.
  let site_depleted = false
  if (plan?.deplete_site && site?.kind === 'public' && site.depleted_at === null) {
    await repository.site.update({
      ...site,
      visits_left: 0,
      depleted_at: at,
    })
    site_depleted = true
    Factory.afterCommit(() => event_bus.emit(AppEvent.WorldSitesUpdated, {}))
  }

  // Relic dig (slice 050 « Excavation »): claimed, or the consolation outcome (once per dig site) and the site stays.
  let relic: ReportExpeditionMetadata['relic'] = null
  let final_text = outcome_text
  const consolation = EMPTY()
  for (const relic_code of plan?.relic_digs ?? []) {
    const { result } = await Factory.getRelicExcavationPort().dig({
      player_id,
      relic_code,
      site,
      origin: movement.origin,
      at,
    })
    relic = {
      code: relic_code,
      name: Factory.getRelicContent().by_code.get(relic_code)?.name ?? relic_code,
      result,
    }
    if (result === 'claimed') {
      if (site?.kind === 'dig' && site.chain_id) {
        const chain_id = site.chain_id
        const progress = (await repository.journal.listChainProgress({ player_id })).find(row => row.chain_id === chain_id)
        await repository.journal.saveChainProgress({
          player_id,
          chain_id,
          step: progress?.step ?? site.chain_step ?? 1,
          status: 'completed',
          started_at: progress?.started_at ?? at,
          completed_at: at,
        })
        await Factory.getObjectiveRecorder().count({
          player_id,
          counter: 'story_chains_completed',
        })
      }
      continue
    }
    final_text = result === 'none_left' ? DIG_NONE_LEFT_TEXT : site?.kind === 'surfacing' ? DIG_BLOCKED_SURFACING_TEXT : DIG_BLOCKED_TEXT
    if (site?.kind === 'dig' && !site.consolation_at) {
      consolation.plasma += DIG_CONSOLATION.plasma
      consolation.water += DIG_CONSOLATION.water
      await repository.site.update({
        ...site,
        consolation_at: at,
      })
    }
  }

  // A trace site is done once its step's fragment is owned.
  if (site?.kind === 'trace' && site.chain_id && site.chain_step !== null) {
    const step_fragment = content.chains.get(site.chain_id)?.steps.find(step => step.step === site.chain_step)?.fragment_id
    if (step_fragment && plan?.fragments.some(fragment => fragment.fragment_id === step_fragment)) {
      const still_open = await repository.site.getById(site.id)
      if (still_open) {
        await repository.site.delete(site.id)
        Factory.afterCommit(() => event_bus.emit(AppEvent.SiteUpdated, {
          player_id,
          site_id: site.id,
        }))
      }
    }
  }

  // Troops: losses, then recruits of the player's faction riding home.
  const troops = await repository.troop.listByMovement({ movement_id: movement.id })
  const survivors = new Map<string, number>((plan?.survivors ?? troops.map(troop => ({
    code: troop.code,
    count: troop.count,
  }))).map(troop => [
    troop.code,
    troop.count,
  ]))
  const kept: TroopEntity[] = []
  for (const troop of troops) {
    const count = survivors.get(troop.code) ?? 0
    survivors.delete(troop.code)
    if (count <= 0) {
      await repository.troop.delete(troop.id)
      continue
    }
    const updated = TroopEntity.create({
      ...troop,
      count,
    })
    kept.push(updated)
  }
  for (const recruit of plan?.recruits ?? []) {
    const existing = kept.findIndex(troop => troop.code === recruit.code)
    if (existing >= 0) {
      kept[existing] = TroopEntity.create({
        ...kept[existing],
        count: kept[existing].count + recruit.count,
      })
    } else {
      const created = TroopEntity.create({
        id: id(),
        code: recruit.code,
        player_id,
        cell_id: null,
        count: recruit.count,
        movement_id: movement.id,
      })
      await repository.troop.create(created)
      kept.push(created)
    }
  }
  for (const troop of kept) {
    await repository.troop.updateOne(troop)
  }

  const logistics = await AppService.getLogisticsModifier({ player_id })
  const capacity = TroopService.getTotalTransportCapacity({
    troops: kept,
    carrier_capacity_multiplier: logistics.transport_capacity,
  })
  // Relic `expedition_reward_multiplier` (slice 050), before the transport cap; the Fouilleurs boost and their
  // « Fouilleur » units (+25 % haul) stack on it (slice 056).
  const guild_bonuses = await AppService.getGuildBonuses({ player_id })
  const digger_haul = kept.some(troop => troop.code === TroopCode.DIGGERS_DIGGER && troop.count > 0) ? 1 + DIGGER_HAUL_BONUS : 1
  const reward = plan
    ? RelicModifiers.expeditionReward(await AppService.getRelicEffects({ player_id })) * guild_bonuses.site_reward * digger_haul
    : 1
  const planned = plan?.resources_found ?? EMPTY()
  const found = {
    plastic: Math.floor(planned.plastic * reward) + consolation.plastic,
    mushroom: Math.floor(planned.mushroom * reward) + consolation.mushroom,
    plasma: Math.floor(planned.plasma * reward) + consolation.plasma,
    water: Math.floor(planned.water * reward) + consolation.water,
  }
  const {
    carried,
    left_behind,
  } = kept.length > 0
    ? capCarriedResources({
      found,
      capacity,
    })
    : {
      carried: EMPTY(),
      left_behind: found,
    }

  let base_movement: MovementEntity | null = null
  let base_arrive_at: number | null = null
  let outcome_kind: ReportMap['outcome'] = 'return'
  // A scout-only party with nothing to carry stays in reconnaissance on the site's cell (slice 064 §5).
  const post = kept.length > 0
    ? await Factory.getFogPort().stay({
      movement,
      troops: kept,
      cargo: carried,
      at,
    })
    : null
  const home = kept.length > 0 && !post ? await Factory.getFogPort().returnHome({ movement }) : null
  if (post) {
    outcome_kind = 'reconnaissance'
  } else if (kept.length > 0 && home) {
    const delay_ms = scaleGameDurationMs((plan?.delay_minutes ?? 0) * 60_000)
    const trip = await createReturnBaseTrip({
      inbound_movement: movement,
      troops: kept,
      arrived_at: at + (plan?.delay_minutes ? delay_ms : 0),
      resources: carried,
      schedule: 'always',
      home,
    })
    base_movement = trip.base_movement
    base_arrive_at = trip.base_arrive_at
  } else {
    // Every unit died, or no settlement is left to go home to (slice 064): the troops are lost.
    await Promise.all(kept.map(troop => repository.troop.delete(troop.id)))
    await repository.movement.delete(movement.id)
  }

  const losses: TroopCount[] = plan?.losses ?? []
  const revealed = applied.revealed_sites[0] ?? null
  const metadata: ReportExpeditionMetadata = {
    site: snapshot
      ? {
        kind: snapshot.kind,
        type: snapshot.type,
        name: snapshot.name,
        tier: snapshot.tier,
        coordinates: snapshot.coordinates,
      }
      : null,
    event: event
      ? {
        id: event.id,
        title: event.title,
        text: event.text,
      }
      : null,
    choice: choice && choice_by && choice.id !== 'auto'
      ? {
        id: choice.id,
        stance: choice.stance,
        label: choice.label,
        by: choice_by,
      }
      : null,
    outcome: {
      id: outcome?.id ?? null,
      text: final_text,
    },
    resources_found: found,
    resources_left_behind: left_behind,
    losses,
    recruits: plan?.recruits ?? [],
    fragments: applied.fragments,
    duplicate_fragments: plan?.duplicates ?? 0,
    revealed_site: revealed
      ? {
        id: revealed.id,
        name: SiteService.displayName(revealed, content),
        coordinates: revealed.coordinates,
      }
      : null,
    skirmish: plan?.skirmish ?? null,
    relic,
    wreckage_seen,
    coefficients_revealed: true,
    revealed_cells,
    delay_minutes: plan?.delay_minutes ?? 0,
    site_depleted,
    return_movement_id: base_movement?.id ?? null,
    note,
  }
  const report = ReportFactory.generateUnread({
    type: ReportType.EXPEDITION,
    movement,
    // Like battle reports, `troops` holds the losses.
    troops: losses.map(loss => TroopEntity.create({
      id: id(),
      code: loss.code,
      player_id,
      cell_id: null,
      count: loss.count,
      movement_id: movement.id,
    })),
    recorded_at: at,
    resources: carried,
    remaining_resources: left_behind,
  })
  await repository.report.createExpeditionReport({
    report,
    site_event_id,
    metadata,
  })
  if (map) {
    await Factory.getFogPort().saveReportMap({
      report_id: report.id,
      map: {
        ...map,
        outcome: outcome_kind,
      },
    })
  }

  // « Expédition commandée » (slice 056): fragments found are copied to the requester.
  if (site) {
    await Factory.getGuildPort().onExpeditionResolved({
      player_id,
      site_id: site.id,
      fragment_ids: applied.fragments.map(fragment => fragment.id),
      at,
    })
  }

  return {
    report_id: report.id,
    outcome_id: outcome?.id ?? null,
    base_movement,
    base_arrive_at,
    outcome_text: final_text,
  }
}
