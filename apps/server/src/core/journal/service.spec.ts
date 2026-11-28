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
