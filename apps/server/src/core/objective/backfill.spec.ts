import { backfillCounters } from '#core/objective/backfill'

describe('backfillCounters (slice 052)', () => {
  it('rebuilds lower bounds of the non-battle counters', () => {
    expect(backfillCounters({
      building_levels: 40,
      cities_owned: 3,
      technology_levels: 9,
      troops_owned: 120,
      defenses_owned: 30,
      outposts_owned: 4,
      trades_filled: 6,
      water_earned: 900,
      transport_reports: 5,
      spy_reports: 2,
      exploration_reports: 11,
      reinforcement_reports: 1,
    })).toEqual({
      // 3 free levels per city.
      buildings_finished: 31,
      research_finished: 9,
      troops_recruited: 120,
      defenses_built: 30,
      cities_founded: 2,
      outposts_founded: 4,
      trades_filled: 6,
      water_earned: 900,
      transports_delivered: 5,
      spy_missions: 2,
      explorations_finished: 11,
      reinforcements_arrived: 1,
    })
  })

  it('never goes below zero', () => {
    const counters = backfillCounters({
      building_levels: 0,
      cities_owned: 0,
      technology_levels: 0,
      troops_owned: 0,
      defenses_owned: 0,
      outposts_owned: 0,
      trades_filled: 0,
      water_earned: 0,
      transport_reports: 0,
      spy_reports: 0,
      exploration_reports: 0,
      reinforcement_reports: 0,
    })
    expect(counters.buildings_finished).toBe(0)
    expect(counters.cities_founded).toBe(0)
  })
})
