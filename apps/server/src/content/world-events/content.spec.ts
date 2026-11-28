import { EXPLORATION_CONTENT } from '#content/exploration/index'
import { WORLD_ENTRIES } from '#content/exploration/fragments/world'
import { typographyProblems } from '#content/exploration/validate'
import { STORY_QUESTS } from '#content/quests/story'
import {
  STORY_CHAIN_TITLES,
  STORY_QUEST_TEXTS,
} from '#content/quests/story-texts'
import { RELIC_CONTENT } from '#content/relics/index'
import { STORY_EVENTS } from '#content/world-events/story'
import { STORY_EVENT_TEXTS } from '#content/world-events/story-texts'
import { storyQuestProblems } from '#core/objective/story'
import { storyEventProblems } from '#core/world-event/story'

const tone = (text: string) => {
  expect(typographyProblems(text)).toEqual([])
  // Never a calendar year, never an Act II or III name in texts every player can read.
  expect(text).not.toMatch(/\b\d{4}\b/)
}

/** Slice 051 §7 (story quests) and §8 (story world events) as shipped with slice 053. */
describe('story content (slice 051 §7–§8)', () => {
  describe('story world events', () => {
    it('ships the five story events of the outline', () => {
      expect(STORY_EVENTS.map(event => event.code)).toEqual([
        'story_first_ruins',
        'story_emergency_broadcast',
        'story_ash_bells',
        'story_resonance',
        'story_gaze',
      ])
    })

    it('passes the boot validation against the real relics, Journal entries and quests', () => {
      expect(storyEventProblems(STORY_EVENTS, STORY_EVENT_TEXTS, {
        relic_powers: Object.fromEntries(RELIC_CONTENT.relics.map(relic => [
          relic.code,
          relic.powers.map(power => power.id),
        ])),
        journal_entries: EXPLORATION_CONTENT.source.world_entries.map(entry => entry.id),
        quest_codes: STORY_QUESTS.map(quest => quest.code),
      })).toEqual([])
    })

    it('matches the relic powers that carry `trigger_world_event` (slice 050)', () => {
      const triggered = RELIC_CONTENT.relics.flatMap(relic => relic.powers.flatMap(power => power.effects
        .filter(effect => effect.kind === 'trigger_world_event')
        .map(effect => ({
          code: (effect as { code: string }).code,
          relic_code: relic.code,
          power_id: power.id,
        }))))
      for (const entry of triggered) {
        const event = STORY_EVENTS.find(candidate => candidate.code === entry.code)
        expect(event?.trigger).toEqual({
          kind: 'relic',
          relic_code: entry.relic_code,
          power_id: entry.power_id,
        })
      }
      expect(triggered.map(entry => entry.code).sort()).toEqual([
        'story_gaze',
        'story_resonance',
      ])
    })

    it('unlocks one world entry each and keeps the texts within limits and tone', () => {
      const unlocked = STORY_EVENTS.flatMap(event => event.effects.filter(effect => effect.kind === 'unlock_journal_entry'))
      expect(unlocked).toHaveLength(5)
      for (const event of STORY_EVENTS) {
        const text = STORY_EVENT_TEXTS[event.code]
        expect(text.title.length).toBeLessThanOrEqual(60)
        expect(text.body.length).toBeLessThanOrEqual(900)
        tone(text.title)
        tone(text.body)
        expect(`${text.title} ${text.body}`).not.toMatch(/VARGA|Voile/)
      }
    })
  })

  describe('world Journal entries', () => {
    it('ships frag.world.1–5 as documents within the fragment limits', () => {
      expect(WORLD_ENTRIES.map(entry => entry.id)).toEqual([
        'frag.world.1',
        'frag.world.2',
        'frag.world.3',
        'frag.world.4',
        'frag.world.5',
      ])
      for (const entry of WORLD_ENTRIES) {
        expect(entry.title.length).toBeLessThanOrEqual(50)
        expect(entry.source.length).toBeLessThanOrEqual(80)
        expect(entry.text.length).toBeLessThanOrEqual(900)
        tone(entry.title)
        tone(entry.source)
        tone(entry.text)
        expect(`${entry.title} ${entry.text}`).not.toMatch(/VARGA|Voile/)
      }
    })
  })

  describe('story quests', () => {
    it('ships the 25 steps of the outline, valid for the engine', () => {
      expect(STORY_QUESTS).toHaveLength(25)
      expect(storyQuestProblems(STORY_QUESTS)).toEqual([])
      const chains = [ ...new Set(STORY_QUESTS.map(quest => quest.chain_code)) ]
      expect(chains).toEqual([
        'chain_mother_compass',
        'chain_strain_heart',
        'chain_rampart_key',
        'chain_first_ash_censer',
        'chain_ostrel_prism',
        'chain_varga_eye',
        'lore_before',
        'lore_last_years',
      ])
      for (const chain of chains) {
        const steps = STORY_QUESTS.filter(quest => quest.chain_code === chain)
        expect(steps[steps.length - 1].is_final).toBe(true)
        expect(STORY_CHAIN_TITLES[chain]).toBeTruthy()
      }
    })

    it('references fragments, chain steps and relics that exist', () => {
      const relics = new Set<string>(RELIC_CONTENT.relics.map(relic => relic.code))
      for (const quest of STORY_QUESTS) {
        if (quest.condition.kind !== 'state') {
          throw new Error(`${quest.code} is not a state condition`)
        }
        const [
          , family,
          code,
        ] = quest.condition.metric.split(':')
        if (family === 'has_fragment') {
          expect(EXPLORATION_CONTENT.fragments.has(code)).toBe(true)
        }
        if (family === 'holds_relic') {
          expect(relics.has(code)).toBe(true)
        }
        if (family === 'site_visited') {
          const [
            chain_id,
            step,
          ] = code.split('.')
          expect(EXPLORATION_CONTENT.source.chains.find(chain => chain.id === chain_id)?.steps.some(candidate => candidate.step === Number(step))).toBe(true)
        }
        expect(Object.values(quest.reward.resources ?? {}).every(amount => (amount ?? 0) > 0)).toBe(true)
      }
    })

    it('gives every step a French title and a short text without coordinates', () => {
      for (const quest of STORY_QUESTS) {
        const text = STORY_QUEST_TEXTS[quest.code]
        expect(text, quest.code).toBeTruthy()
        expect(text.text.length).toBeLessThanOrEqual(200)
        expect(text.text).not.toMatch(/\(\s*\d+\s*,\s*\d+\s*\)|\{/)
        tone(text.title)
        tone(text.text)
      }
      for (const title of Object.values(STORY_CHAIN_TITLES)) {
        tone(title)
      }
    })
  })
})
