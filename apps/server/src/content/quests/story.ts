import type { StoryQuestDefinition } from '#core/objective/type/story-quest'
import type { ObjectiveReward } from '#core/objective/type'

/**
 * Story quests (slice 051 §7, engine of slice 052): one entry per step of each story chain and lore arc. Slice 049
 * starts step 1 when a chain starts (fragment 1) or when the first fragment of a lore arc is found; slice 052 starts
 * the next step on claim. Conditions are `story:*` state metrics; rewards are resources only.
 */
const reward = (plastic: number, mushroom: number, plasma: number, water: number): { resources: ObjectiveReward } => ({
  resources: Object.fromEntries(Object.entries({
    plastic,
    mushroom,
    plasma,
    water,
  }).filter(([
    , amount,
  ]) => amount > 0)),
})

const step = (
  chain_code: string,
  order: number,
  metric: `story:${'has_fragment' | 'site_visited' | 'fragment_count' | 'holds_relic'}:${string}`,
  resources: { resources: ObjectiveReward },
  {
    target = 1, is_final = false 
  }: { target?: number, is_final?: boolean } = {}
): StoryQuestDefinition => ({
  code: `${chain_code}_${String(order).padStart(2, '0')}`,
  chain_code,
  order,
  condition: {
    kind: 'state',
    metric,
    target,
  },
  reward: resources,
  is_final,
})

export const STORY_QUESTS: StoryQuestDefinition[] = [
  step('chain_mother_compass', 1, 'story:has_fragment:frag.mother_compass.1', reward(1500, 1500, 0, 0)),
  step('chain_mother_compass', 2, 'story:has_fragment:frag.mother_compass.3', reward(3000, 3000, 300, 0)),
  step('chain_mother_compass', 3, 'story:has_fragment:frag.mother_compass.5', reward(5000, 5000, 800, 100)),
  step('chain_mother_compass', 4, 'story:holds_relic:mother_compass', reward(0, 0, 2000, 300), { is_final: true }),

  step('chain_strain_heart', 1, 'story:has_fragment:frag.strain_heart.1', reward(1500, 1500, 0, 0)),
  step('chain_strain_heart', 2, 'story:has_fragment:frag.strain_heart.3', reward(3000, 3000, 300, 0)),
  step('chain_strain_heart', 3, 'story:holds_relic:strain_heart', reward(0, 5000, 1000, 200), { is_final: true }),

  step('chain_rampart_key', 1, 'story:has_fragment:frag.rampart_key.1', reward(1500, 1500, 0, 0)),
  step('chain_rampart_key', 2, 'story:has_fragment:frag.rampart_key.4', reward(3000, 3000, 400, 0)),
  step('chain_rampart_key', 3, 'story:has_fragment:frag.rampart_key.6', reward(5000, 5000, 800, 100)),
  step('chain_rampart_key', 4, 'story:holds_relic:rampart_key', reward(0, 0, 2000, 300), { is_final: true }),

  step('chain_first_ash_censer', 1, 'story:has_fragment:frag.first_ash_censer.1', reward(2000, 2000, 200, 0)),
  step('chain_first_ash_censer', 2, 'story:has_fragment:frag.first_ash_censer.3', reward(4000, 4000, 600, 0)),
  step('chain_first_ash_censer', 3, 'story:holds_relic:first_ash_censer', reward(6000, 6000, 1500, 200), { is_final: true }),

  step('chain_ostrel_prism', 1, 'story:has_fragment:frag.ostrel_prism.1', reward(2000, 2000, 300, 0)),
  step('chain_ostrel_prism', 2, 'story:has_fragment:frag.ostrel_prism.4', reward(4000, 4000, 800, 100)),
  step('chain_ostrel_prism', 3, 'story:holds_relic:ostrel_prism', reward(0, 0, 3000, 300), { is_final: true }),

  step('chain_varga_eye', 1, 'story:has_fragment:frag.varga_eye.1', reward(3000, 3000, 500, 0)),
  step('chain_varga_eye', 2, 'story:has_fragment:frag.varga_eye.3', reward(5000, 5000, 1000, 100)),
  // The dig of the vitrified crater, won or not.
  step('chain_varga_eye', 3, 'story:site_visited:varga_eye.7', reward(6000, 6000, 1500, 200)),
  step('chain_varga_eye', 4, 'story:holds_relic:varga_eye', reward(0, 0, 3000, 500), { is_final: true }),

  step('lore_before', 1, 'story:fragment_count:before', reward(2000, 2000, 200, 0), { target: 4 }),
  step('lore_before', 2, 'story:fragment_count:before', reward(4000, 4000, 600, 100), {
    target: 8,
    is_final: true,
  }),

  step('lore_last_years', 1, 'story:fragment_count:last_years', reward(3000, 3000, 500, 0), { target: 4 }),
  step('lore_last_years', 2, 'story:fragment_count:last_years', reward(5000, 5000, 1000, 200), {
    target: 8,
    is_final: true,
  }),
]
