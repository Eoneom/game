import { JournalService } from '#core/journal/service'

describe('JournalService (slice 049)', () => {
  it('opens the last_years arc with 4 before fragments or 2 steps of a chain', () => {
    expect(JournalService.isArcUnlocked('before', {
      fragment_counts: {},
      chain_steps: {},
    })).toBe(true)
    expect(JournalService.isArcUnlocked('last_years', {
      fragment_counts: { before: 3 },
      chain_steps: { mother_compass: 1 },
    })).toBe(false)
    expect(JournalService.isArcUnlocked('last_years', {
      fragment_counts: { before: 4 },
      chain_steps: {},
    })).toBe(true)
    expect(JournalService.isArcUnlocked('last_years', {
      fragment_counts: {},
      chain_steps: { rampart_key: 2 },
    })).toBe(true)
  })
})

describe('JournalService discovery (slice 059)', () => {
  it('shows the Journal with a fragment or an unlocked world entry only', () => {
    expect(JournalService.isVisible({
      owned_fragments: 0,
      unlocked_world_entries: 0,
    })).toBe(false)
    expect(JournalService.isVisible({
      owned_fragments: 1,
      unlocked_world_entries: 0,
    })).toBe(true)
    expect(JournalService.isVisible({
      owned_fragments: 0,
      unlocked_world_entries: 1,
    })).toBe(true)
  })

  it('opens the « Reliques » tab with a relic hint, a chain fragment or a relic copy', () => {
    const none = {
      owns_relic_hint: false,
      owns_chain_fragment: false,
      relic_copies: 0,
    }
    expect(JournalService.hasRelicClue(none)).toBe(false)
    expect(JournalService.hasRelicClue({
      ...none,
      owns_relic_hint: true,
    })).toBe(true)
    expect(JournalService.hasRelicClue({
      ...none,
      owns_chain_fragment: true,
    })).toBe(true)
    expect(JournalService.hasRelicClue({
      ...none,
      relic_copies: 1,
    })).toBe(true)
  })

  it('calls an arc complete only when every fragment is owned', () => {
    const arc_ids = [
      'frag.a.1',
      'frag.a.2',
    ]
    expect(JournalService.isArcComplete({
      owned_ids: new Set([ 'frag.a.1' ]),
      arc_ids,
    })).toBe(false)
    expect(JournalService.isArcComplete({
      owned_ids: new Set([
        'frag.a.1',
        'frag.a.2',
      ]),
      arc_ids,
    })).toBe(true)
    expect(JournalService.isArcComplete({
      owned_ids: new Set(),
      arc_ids: [],
    })).toBe(false)
  })
})
