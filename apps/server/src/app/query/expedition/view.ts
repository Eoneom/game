import { Factory } from '#adapter/factory'
import { loadStoryContext } from '#app/command/expedition/story'
import type { ExpeditionEventView } from '@eoneom/api-client/src/endpoints/expedition/shared'
import { isChoiceAvailable } from '#core/expedition/draw'
import { ExpeditionError } from '#core/expedition/error'
import type { SiteEventRecord } from '#core/expedition/record'

/** Art of a site event: the site type picture (slice 047 conventions; placeholders on the web until drawn). */
const siteImage = (type: string) => `/sites/${type}.webp`

/**
 * The owner's view of a site event (slice 049): the scene, the choices with their availability against the arrival
 * profile, the default choice and, once resolved, the result. Weights, outcomes and the seed never leave the server.
 */
export async function buildExpeditionEventView(record: SiteEventRecord): Promise<ExpeditionEventView> {
  const repository = Factory.getRepository()
  const content = Factory.getExplorationContent()
  const event = content.events.get(record.event_id)
  const player = await repository.player.get(record.player_id)
  const story = await loadStoryContext({
    player_id: record.player_id,
    faction_code: player.faction_code,
  })
  const context = {
    story,
    profile: record.profile,
  }
  // Slice 056: a Fouilleur sees the likely outcome of each choice (its heaviest outcome).
  const { site_hint } = await Factory.getGuildPort().bonuses({ player_id: record.player_id })
  const likelyOutcome = (outcomes: { weight: number, text: string }[]): string | null => {
    const likely = [ ...outcomes ].sort((left, right) => right.weight - left.weight)[0]
    if (!likely) {
      return null
    }
    return likely.text.length > 140 ? `${likely.text.slice(0, 139)}…` : likely.text
  }
  return {
    id: record.id,
    status: record.status,
    site: {
      id: record.site_id,
      kind: record.site.kind,
      name: record.site.name,
      type: record.site.type,
      tier: record.site.tier,
      coordinates: record.site.coordinates,
    },
    movement_id: record.movement_id,
    arrived_at: record.created_at,
    expires_at: record.expires_at,
    event: {
      title: event?.title ?? record.site.name,
      text: event?.text ?? 'Le terrain a changé depuis l\'arrivée de vos troupes.',
      image: siteImage(record.site.type),
    },
    choices: (event?.choices ?? []).map(choice => ({
      id: choice.id,
      stance: choice.stance,
      label: choice.label,
      hint: choice.hint ?? null,
      available: isChoiceAvailable(choice, context),
      requirement_text: choice.requirement_text ?? null,
      ...(site_hint ? { likely_outcome: likelyOutcome(choice.outcomes) } : {}),
    })),
    default_choice_id: record.default_choice_id,
    troops: record.profile.troops,
    transport_capacity: record.profile.transport_capacity,
    result: record.status === 'pending' || !record.outcome
      ? null
      : {
        choice_id: record.choice_id,
        text: record.outcome.text,
        report_id: record.outcome.report_id,
      },
  }
}

/** One site event of the viewer; `expedition:event-not-found` / `expedition:event-not-owner` otherwise. */
export async function getExpeditionEvent({
  player_id,
  site_event_id,
}: {
  player_id: string
  site_event_id: string
}): Promise<ExpeditionEventView> {
  const record = await Factory.getRepository().site_event.getById(site_event_id)
  if (!record) {
    throw new Error(ExpeditionError.EVENT_NOT_FOUND)
  }
  if (record.player_id !== player_id) {
    throw new Error(ExpeditionError.EVENT_NOT_OWNER)
  }
  return buildExpeditionEventView(record)
}

/** The viewer's pending site events, soonest timeout first. */
export async function listPendingExpeditionEvents({ player_id }: { player_id: string }): Promise<ExpeditionEventView[]> {
  const records = await Factory.getRepository().site_event.listPendingByPlayer({ player_id })
  return Promise.all(records.map(buildExpeditionEventView))
}
