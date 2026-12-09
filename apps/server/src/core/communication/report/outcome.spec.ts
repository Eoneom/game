import {
  battleOutcome,
  spyOutcome,
} from '#core/communication/report/outcome'

describe('report outcome (slice 075)', () => {
  it.each([
    [ 'attacker', 'attacker', 'victory' ],
    [ 'attacker', 'defender', 'defeat' ],
    [ 'attacker', 'draw', 'draw' ],
    [ 'defender', 'attacker', 'defeat' ],
    [ 'defender', 'defender', 'victory' ],
    [ 'defender', 'draw', 'draw' ],
    [ 'reinforcement', 'attacker', 'defeat' ],
    [ 'reinforcement', 'defender', 'victory' ],
    [ 'reinforcement', 'draw', 'draw' ],
  ] as const)('a %s reads a %s win as %s', (perspective, winner, expected) => {
    expect(battleOutcome({
      perspective,
      winner,
    })).toBe(expected)
  })

  it('reads a spy mission as a success, a failure or cancelled', () => {
    expect(spyOutcome({
      success: true,
      aborted: false,
    })).toBe('success')
    expect(spyOutcome({
      success: false,
      aborted: false,
    })).toBe('failure')
    expect(spyOutcome({
      success: false,
      aborted: true,
    })).toBe('cancelled')
  })
})
