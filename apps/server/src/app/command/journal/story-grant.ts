import { Factory } from '#adapter/factory'
import { loadStoryContext } from '#app/command/expedition/story'
import { applyStoryChanges } from '#app/command/journal/grant'
import { runCommand } from '#command/run'
import type { Effect } from '#content/exploration/schema'
import { resolveOutcome } from '#core/expedition/effects'
import { createSeededRandom } from '#core/expedition/random'
import { isChainId } from '#core/journal/constant/arc'
import type { StoryGrant } from '#core/objective/type/story-quest'
import { NEUTRAL_COMBAT_MODIFIERS } from '#core/combat/type/battle-stack'
import type { Coordinates } from '#core/world/value/coordinates'

/**
 * `StoryGrantPort.grant` (slice 049 for slice 052), in the claim transaction: `fragment` grants that fragment (a chain
 * fragment only as the player's next step); `site_reveal` (`<chain_id>.<step>`) reveals the private site of that step
 * when it is the next one. Anything else is ignored and logged.
 */
export async function grantStoryRewards({
  player_id,
  grants,
  at,
}: {
  player_id: string
  grants: StoryGrant[]
  at: number
}): Promise<void> {
  await runCommand('journal:story-grant', async () => {
    const repository = Factory.getRepository()
    const content = Factory.getExplorationContent()
    const logger = Factory.getLogger('app:command:journal:story-grant')
    const player = await repository.player.get(player_id)
    const story = await loadStoryContext({
      player_id,
      faction_code: player.faction_code,
    })
    const effects: Effect[] = []
    for (const grant of grants) {
      if (grant.kind === 'fragment' && content.fragments.has(grant.code)) {
        effects.push({
          kind: 'fragment',
          id: grant.code,
        })
        continue
      }
      const match = /^([a-z_]+)\.(\d+)$/.exec(grant.code)
      const chain = match && isChainId(match[1]) ? content.chains.get(match[1]) : undefined
      const step = Number(match?.[2])
      const previous = chain?.steps.find(candidate => candidate.step === step - 1)
      if (grant.kind === 'site_reveal' && chain && previous?.anchor && (story.chain_steps[chain.id] ?? 0) === step - 1) {
        effects.push({
          kind: 'reveal_site',
          chain: chain.id,
          step,
          anchor: previous.anchor,
        })
        continue
      }
      logger.warn('story grant ignored', {
        player_id,
        kind: grant.kind,
        code: grant.code,
      })
    }
    if (effects.length === 0) {
      return
    }

    const seed = Factory.getRandomSource().seed()
    const plan = resolveOutcome({
      outcome: {
        id: 'grant',
        weight: 1,
        text: '',
        effects,
      },
      troops: [],
      env: {
        content,
        story,
        profile: {
          troops: [],
          roles: {},
          combat_attack: 0,
          transport_capacity: 0,
        },
        faction_code: player.faction_code,
        tier: null,
        combat_modifiers: NEUTRAL_COMBAT_MODIFIERS,
        random: createSeededRandom(seed, 'grant'),
      },
    })
    // Without a previous site the story starts again from the player's first city.
    const [ city ] = await repository.city.list({ player_id })
    const origin: Coordinates = city ? (await repository.cell.getById(city.cell_id)).coordinates : {
      x: 1,
      y: 1,
    }
    await applyStoryChanges({
      player_id,
      story,
      fragments: plan.fragments,
      reveal_sites: plan.reveal_sites,
      completed_chains: plan.completed_chains,
      origin,
      seed,
      site_event_id: null,
      at,
    })
  })
}
