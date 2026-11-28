import { fixtureExplorationContent } from '#app/test-support/exploration-content'
import {
  defaultChoiceFor,
  drawSiteEvent,
  isChoiceAvailable,
} from '#core/expedition/draw'
import { buildTroopProfile } from '#core/expedition/profile'
import { createSeededRandom } from '#core/expedition/random'
import type { StoryContext } from '#core/expedition/type'
import { FactionCode } from '#core/faction/constant/code'
import { TroopCode } from '#core/troop/constant/code'

const content = fixtureExplorationContent()
const bunker = content.events_by_type.get('bunker') ?? []

const story = (before = 0): StoryContext => ({
  faction_code: FactionCode.THE_CONFEDERATION,
  owned_fragment_ids: new Set(),
  fragment_counts: { before },
  chain_steps: {},
  completed_chains: new Set(),
})

const profile = (code: TroopCode) => buildTroopProfile({
  troops: [
    {
      code,
      count: 2,
    },
  ],
  carrier_capacity_multiplier: 1,
})

describe('site event draw (slice 049)', () => {
  it('only draws events whose conditions hold', () => {
    for (let seed = 0; seed < 20; seed += 1) {
      expect(drawSiteEvent({
        candidates: bunker,
        context: {
          story: story(0),
          profile: profile(TroopCode.EXPLORER),
        },
        recent_event_ids: [],
        random: createSeededRandom(seed, 'draw'),
      })?.id).toBe('evt.bunker.01')
    }
  })

  it('skips the last resolved events unless nothing else is left', () => {
    const context = {
      story: story(1),
      profile: profile(TroopCode.EXPLORER),
    }
    for (let seed = 0; seed < 10; seed += 1) {
      expect(drawSiteEvent({
        candidates: bunker,
        context,
        recent_event_ids: [ 'evt.bunker.01' ],
        random: createSeededRandom(seed, 'draw'),
      })?.id).toBe('evt.bunker.02')
    }
    expect(drawSiteEvent({
      candidates: bunker,
      context,
      recent_event_ids: [
        'evt.bunker.01',
        'evt.bunker.02',
      ],
      random: createSeededRandom(1, 'draw'),
    })).not.toBeNull()
  })

  it('checks choice requirements against the arrival profile', () => {
    const [ bold ] = bunker[0].choices
    expect(isChoiceAvailable(bold, {
      story: story(),
      profile: profile(TroopCode.EXPLORER),
    })).toBe(false)
    expect(isChoiceAvailable(bold, {
      story: story(),
      profile: profile(TroopCode.LEGIONNAIRE),
    })).toBe(true)
  })

  it('defaults to the stance, then careful, then leave', () => {
    const context = {
      story: story(),
      profile: profile(TroopCode.EXPLORER),
    }
    expect(defaultChoiceFor({
      event: bunker[0],
      stance: 'leave',
      context,
    }).id).toBe('leave')
    expect(defaultChoiceFor({
      event: bunker[0],
      stance: 'bold',
      context,
    }).id).toBe('careful')
    const only_bold_and_leave = {
      ...bunker[0],
      choices: bunker[0].choices.filter(choice => choice.stance !== 'careful'),
    }
    expect(defaultChoiceFor({
      event: only_bold_and_leave,
      stance: 'bold',
      context,
    }).id).toBe('leave')
  })
})
