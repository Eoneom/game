import { Factory } from '#adapter/factory'
import { TERRAIN_DEFENSE_MULTIPLIER } from '#core/world/constant/terrain'
import { finishExpedition } from '#app/command/expedition/finish'
import { loadStoryContext } from '#app/command/expedition/story'
import { AppService } from '#app/service'
import { runCommand } from '#command/run'
import {
  defaultChoiceFor,
  isChoiceAvailable,
} from '#core/expedition/draw'
import {
  pickOutcome,
  resolveOutcome,
} from '#core/expedition/effects'
import { ExpeditionError } from '#core/expedition/error'
import { createSeededRandom } from '#core/expedition/random'
import type {
  ChoiceBy,
  SiteEventRecord,
} from '#core/expedition/record'
import { AppEvent } from '#core/events'

/** Text of a pending event whose content or site disappeared (slice 049 « Content changes while events are pending »). */
const TERRAIN_CHANGED_TEXT = 'Le terrain a changé ; vos troupes rentrent.'

interface ResolveSiteEventResult {
  site_event: SiteEventRecord
  report_id: string
}

/**
 * Resolves a pending site event (slice 049 « Resolving a choice »), under a row lock: the player's choice, the default
 * choice at the timeout (`by: 'timeout'`, status `expired`), or the admin. `terrain_changed` (the site was removed)
 * resolves without effect. The outcome is a deterministic function of `(seed, choice_id)`.
 */
export async function resolveSiteEvent({
  site_event_id,
  player_id,
  choice_id,
  by,
  at,
  terrain_changed = false,
}: {
  site_event_id: string
  /** The caller's player; omitted by the timeout job and the admin. */
  player_id?: string
  /** `null`: the default choice. */
  choice_id: string | null
  by: ChoiceBy
  at: number
  terrain_changed?: boolean
}): Promise<ResolveSiteEventResult> {
  return runCommand('expedition:resolve', async () => {
    const repository = Factory.getRepository()
    const content = Factory.getExplorationContent()

    const record = await repository.site_event.getForUpdate(site_event_id)
    if (!record) {
      throw new Error(ExpeditionError.EVENT_NOT_FOUND)
    }
    if (player_id && record.player_id !== player_id) {
      throw new Error(ExpeditionError.EVENT_NOT_OWNER)
    }
    if (record.status !== 'pending') {
      throw new Error(ExpeditionError.EVENT_ALREADY_RESOLVED)
    }
    if (!record.movement_id) {
      throw new Error(ExpeditionError.EVENT_NOT_FOUND)
    }

    const owner = await repository.player.get(record.player_id)
    const movement = await repository.movement.getById(record.movement_id)
    const event = terrain_changed ? undefined : content.events.get(record.event_id)
    const site = record.site_id ? await repository.site.getForUpdate(record.site_id) : null

    let result
    let resolved_choice_id: string | null = null
    if (!event) {
      result = await finishExpedition({
        player_id: record.player_id,
        movement,
        site,
        snapshot: record.site,
        event: null,
        choice: null,
        choice_by: by,
        outcome: null,
        plan: null,
        story: null,
        seed: record.seed,
        site_event_id: record.id,
        at,
        wreckage_seen: null,
        note: TERRAIN_CHANGED_TEXT,
        outcome_text: TERRAIN_CHANGED_TEXT,
        map: record.profile.arrival_map ?? null,
      })
    } else {
      const story = await loadStoryContext({
        player_id: record.player_id,
        faction_code: owner.faction_code,
      })
      const context = {
        story,
        profile: record.profile,
      }
      const choice = choice_id
        ? event.choices.find(candidate => candidate.id === choice_id)
        : event.choices.find(candidate => candidate.id === record.default_choice_id) ?? defaultChoiceFor({
          event,
          stance: movement.site_stance ?? 'careful',
          context,
        })
      if (!choice) {
        throw new Error(ExpeditionError.INVALID_CHOICE)
      }
      if (choice_id && !isChoiceAvailable(choice, context)) {
        throw new Error(ExpeditionError.CHOICE_UNAVAILABLE)
      }
      resolved_choice_id = choice.id
      const random = createSeededRandom(record.seed, `choice:${choice.id}`)
      const outcome = pickOutcome(choice.outcomes, random)
      if (!outcome) {
        throw new Error(ExpeditionError.INVALID_CONTENT)
      }
      const troops = await repository.troop.listByMovement({ movement_id: movement.id })
      const plan = resolveOutcome({
        outcome,
        troops: troops.map(troop => ({
          code: troop.code,
          count: troop.count,
        })),
        env: {
          content,
          story,
          profile: record.profile,
          faction_code: owner.faction_code,
          tier: record.site.kind === 'public' ? record.site.tier : null,
          combat_modifiers: await AppService.getCombatModifiers({ player_id: record.player_id }),
          terrain_defense: TERRAIN_DEFENSE_MULTIPLIER[(await repository.cell.getCell({ coordinates: movement.destination })).terrain] ?? 1,
          random,
          // Stratigraphie (slice 056).
          extra_fragment_chance: (await AppService.getGuildBonuses({ player_id: record.player_id })).fragment_chance_bonus,
        },
      })
      result = await finishExpedition({
        player_id: record.player_id,
        movement,
        site,
        snapshot: record.site,
        event,
        choice,
        choice_by: by,
        outcome,
        plan,
        story,
        seed: record.seed,
        site_event_id: record.id,
        at,
        wreckage_seen: null,
        note: null,
        outcome_text: outcome.text,
        map: record.profile.arrival_map ?? null,
      })
      await Factory.getObjectiveRecorder().count({
        player_id: record.player_id,
        counter: 'site_events_resolved',
      })
    }

    // The resolution may delete its site (trace step done, relic dug): keep no reference to a deleted row.
    const site_still_exists = record.site_id ? Boolean(await repository.site.getById(record.site_id)) : false
    const resolved: SiteEventRecord = {
      ...record,
      site_id: site_still_exists ? record.site_id : null,
      status: by === 'timeout' ? 'expired' : 'resolved',
      choice_id: resolved_choice_id,
      choice_by: by,
      outcome: {
        outcome_id: result.outcome_id,
        text: result.outcome_text,
        report_id: result.report_id,
      },
      resolved_at: at,
    }
    await repository.site_event.update(resolved)

    Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.ExpeditionEventResolved, {
      player_id: record.player_id,
      site_event_id: record.id,
      report_id: result.report_id,
      by,
    }))

    return {
      site_event: resolved,
      report_id: result.report_id,
    }
  })
}

/** Job `expedition.event-expire` (slice 049): applies the default choice; does nothing once resolved. */
export async function expireSiteEvent({
  site_event_id,
  at,
}: {
  site_event_id: string
  at: number
}): Promise<void> {
  const record = await Factory.getRepository().site_event.getById(site_event_id)
  if (!record || record.status !== 'pending') {
    return
  }
  await resolveSiteEvent({
    site_event_id,
    choice_id: null,
    by: 'timeout',
    at,
  })
}
