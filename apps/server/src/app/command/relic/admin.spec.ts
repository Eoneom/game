import {
  adminAssignRelic,
  adminAwakenRelic,
  adminReleaseRelic,
  adminResetRelic,
} from '#app/command/relic/admin'
import { RelicWorld } from '#app/test-support/relic-world'
import { RelicError } from '#core/relic/error'

const AT = 5_000_000

/** Admin actions on relic copies (slice 050). */
describe('relic admin commands (slice 050)', () => {
  let world: RelicWorld

  beforeEach(() => {
    world = new RelicWorld()
    world.install()
    world.seedCopies()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const cityOf = () => {
    const player = world.addPlayer()
    return world.addCity({
      player_id: player.id,
      at: {
        x: 10,
        y: 10,
      },
    })
  }

  it('assigns an unclaimed copy to a city\'s owner and refuses a taken one', async () => {
    const city = cityOf()
    const copy = world.copiesOf('ostrel_prism')[0]

    const assigned = await adminAssignRelic({
      copy_id: copy.id,
      city_id: city.id,
      at: AT,
    })

    expect(assigned).toMatchObject({
      state: 'held',
      player_id: city.player_id,
      city_id: city.id,
      acquired_via: 'admin',
    })
    expect(world.copies.get(copy.id)?.state).toBe('held')
    await expect(adminAssignRelic({
      copy_id: copy.id,
      city_id: city.id,
      at: AT,
    })).rejects.toThrow(RelicError.NOT_UNCLAIMED)
  })

  it('releases a held copy back to unclaimed, and leaves an unclaimed one as it is', async () => {
    const held = world.hold('ostrel_prism', cityOf())

    const released = await adminReleaseRelic({
      copy_id: held.id,
      at: AT,
    })

    expect(released).toMatchObject({
      state: 'unclaimed',
      player_id: null,
      city_id: null,
    })
    const unclaimed = world.copiesOf('rampart_key')[0]
    expect(await adminReleaseRelic({
      copy_id: unclaimed.id,
      at: AT,
    })).toEqual(unclaimed)
  })

  it('resets the cooldowns, the last transfer and the running effects of a copy', async () => {
    const city = cityOf()
    const held = world.hold('ostrel_prism', city, {
      cooldowns: { 'prism.resonance': AT + 1_000 },
      last_transfer_at: AT - 10,
    })
    world.effects.set('effect-1', {
      id: 'effect-1',
      copy_id: held.id,
      power_id: 'prism.resonance',
      player_id: city.player_id,
      city_id: city.id,
      target: null,
      started_at: AT - 10,
      ends_at: AT + 10_000,
    })

    const reset = await adminResetRelic({ copy_id: held.id })

    expect(reset).toMatchObject({
      cooldowns: {},
      last_transfer_at: null,
    })
    expect(world.copies.get(held.id)).toMatchObject({
      cooldowns: {},
      last_transfer_at: null,
    })
    expect([ ...world.effects.values() ].filter(effect => effect.copy_id === held.id)).toEqual([])
  })

  it('awakens a dormant copy and leaves an awake one as it is', async () => {
    const dormant = world.copiesOf('varga_eye')[0]
    expect(dormant.dormant).toBe(true)

    const awake = await adminAwakenRelic({
      copy_id: dormant.id,
      at: AT,
    })

    expect(awake.dormant).toBe(false)
    expect(world.copies.get(dormant.id)?.dormant).toBe(false)
    expect(await adminAwakenRelic({
      copy_id: dormant.id,
      at: AT,
    })).toEqual(world.copies.get(dormant.id))
  })

  it('refuses an unknown copy', async () => {
    for (const run of [
      () => adminReleaseRelic({
        copy_id: 'nope',
        at: AT,
      }),
      () => adminResetRelic({ copy_id: 'nope' }),
      () => adminAwakenRelic({
        copy_id: 'nope',
        at: AT,
      }),
    ]) {
      await expect(run()).rejects.toThrow(RelicError.NOT_FOUND)
    }
  })
})
