import * as story_content from '#content/quests/story'
import { claimObjective } from '#app/command/objective/claim'
import { evaluatePlayerObjectives } from '#app/command/objective/evaluate'
import { startStoryQuest } from '#app/command/objective/start-story-quest'
import {
  CITY_ID,
  ObjectiveWorld,
  PLAYER_ID,
  SYSTEM_PLAYER_ID
} from '#app/test-support/objective-world'
import { ObjectiveError } from '#core/objective/error'
import { StoryQuestDefinition } from '#core/objective/type/story-quest'

const AT = Date.UTC(2026, 10, 27, 10, 0)

const QUESTS: StoryQuestDefinition[] = [
  {
    code: 'lore_before_01',
    chain_code: 'lore_before',
    order: 1,
    condition: {
      kind: 'state',
      metric: 'story:fragment_count:before',
      target: 4,
    },
    reward: {
      resources: { plastic: 700 },
      grants: [
        {
          kind: 'fragment',
          code: 'before_05',
        },
      ],
    },
    is_final: false,
  },
  {
    code: 'lore_before_02',
    chain_code: 'lore_before',
    order: 2,
    condition: {
      kind: 'state',
      metric: 'story:fragment_count:before',
      target: 6,
    },
    reward: { resources: { mushroom: 900 } },
    is_final: true,
  },
]

describe('story quests (slice 052 contract)', () => {
  let world: ObjectiveWorld
  // Slice 051 ships real quests: they are set aside while these fixtures run.
  let authored: StoryQuestDefinition[] = []

  beforeEach(() => {
    world = new ObjectiveWorld().install()
    authored = story_content.STORY_QUESTS.splice(0)
    story_content.STORY_QUESTS.push(...QUESTS)
  })

  afterEach(() => {
    story_content.STORY_QUESTS.splice(0)
    story_content.STORY_QUESTS.push(...authored)
    vi.restoreAllMocks()
  })

  it('starts a quest once and asks for an evaluation', async () => {
    await startStoryQuest({
      player_id: PLAYER_ID,
      quest_code: 'lore_before_01',
      at: AT,
    })
    await startStoryQuest({
      player_id: PLAYER_ID,
      quest_code: 'lore_before_01',
      at: AT,
    })
    expect(world.rows({ kind: 'story' })).toHaveLength(1)
    expect(world.rows({ kind: 'story' })[0]).toMatchObject({
      status: 'active',
      target: 4,
      reward: { plastic: 700 },
    })
    expect(world.recorder.notify).toHaveBeenCalledTimes(1)
  })

  it('rejects a step whose previous step is not claimed, and ignores system players', async () => {
    await expect(startStoryQuest({
      player_id: PLAYER_ID,
      quest_code: 'lore_before_02',
      at: AT,
    })).rejects.toThrow(ObjectiveError.STORY_OUT_OF_ORDER)
    await startStoryQuest({
      player_id: SYSTEM_PLAYER_ID,
      quest_code: 'lore_before_01',
      at: AT,
    })
    expect(world.objectives).toEqual([])
  })

  it('completes through StoryStatePort (fragment count above 1), passes the grants on claim and starts the next step', async () => {
    await startStoryQuest({
      player_id: PLAYER_ID,
      quest_code: 'lore_before_01',
      at: AT,
    })
    world.fragment_counts.before = 3
    await evaluatePlayerObjectives({
      player_id: PLAYER_ID,
      at: AT,
    })
    expect(world.rows({ kind: 'story' })[0].status).toBe('active')

    world.fragment_counts.before = 4
    await evaluatePlayerObjectives({
      player_id: PLAYER_ID,
      at: AT,
    })
    const [ first ] = world.rows({ kind: 'story' })
    expect(first.status).toBe('completed')

    await claimObjective({
      player_id: PLAYER_ID,
      objective_id: first.id,
      city_id: CITY_ID,
      at: AT,
    })
    expect(world.grants).toHaveBeenCalledWith({
      player_id: PLAYER_ID,
      grants: [
        {
          kind: 'fragment',
          code: 'before_05',
        },
      ],
    })
    expect(world.rows({ kind: 'story' }).map(row => `${row.code}:${row.status}`)).toEqual([
      'lore_before_01:claimed',
      'lore_before_02:active',
    ])
  })

  it('counts nothing when the final step is claimed', async () => {
    world.insertObjective({
      kind: 'story',
      code: 'lore_before_01',
      status: 'claimed',
    })
    const last = world.insertObjective({
      kind: 'story',
      code: 'lore_before_02',
      status: 'completed',
      reward: { mushroom: 900 },
    })
    await claimObjective({
      player_id: PLAYER_ID,
      objective_id: last.id,
      city_id: CITY_ID,
      at: AT,
    })
    expect(world.recorder.count).not.toHaveBeenCalled()
    expect(world.rows({ kind: 'story' })).toHaveLength(2)
    expect(world.stock.mushroom).toBe(1000)
  })
})
