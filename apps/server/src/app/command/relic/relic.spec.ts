import { Factory } from '#adapter/factory'
import { activateRelicPower } from '#app/command/relic/activate'
import { adminAssignRelic } from '#app/command/relic/admin'
import { captureCityRelics } from '#app/command/relic/capture'
import { ensureRelicCopies } from '#app/command/relic/ensure'
import { excavateRelic } from '#app/command/relic/excavate'
import {
  cancelRelicRebuild,
  finishRelicRebuild,
  startRelicRebuild,
} from '#app/command/relic/rebuild'
import {
  finishRelicStudy,
  startRelicStudy,
} from '#app/command/relic/study'
import {
  arriveRelicTransfer,
  transferRelic,
} from '#app/command/relic/transfer'
import { runRelicWorldTrigger } from '#app/command/relic/world-trigger'
import { pickSurfacingCandidate } from '#app/command/relic/world-port'
import { getRelicOverview } from '#app/query/relic/overview'
import { fixedRandom } from '#app/test-support/expedition-world'
import { spyObjectiveRecorder } from '#app/test-support/objective-recorder'
import { RelicWorld } from '#app/test-support/relic-world'
import { BuildingCode } from '#core/building/constant/code'
import { AppEvent } from '#core/events'
import { RelicError } from '#core/relic/error'
import { RelicService } from '#core/relic/service'
import { TroopCode } from '#core/troop/constant/code'

const AT = 5_000_000

describe('relics (slice 050)', () => {
  let world: RelicWorld

  beforeEach(() => {
    world = new RelicWorld()
    world.install()
    world.seedCopies()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('copies', () => {
    it('boot creates 3 copies per relic, dormant when the relic starts dormant, and is idempotent', async () => {
      const empty = new RelicWorld()
      empty.install()
      expect(await ensureRelicCopies()).toBe(18)
      expect(await ensureRelicCopies()).toBe(0)
      expect(empty.copiesOf('varga_eye').every(copy => copy.dormant)).toBe(true)
      expect(empty.copiesOf('ostrel_prism').every(copy => !copy.dormant && copy.state === 'unclaimed')).toBe(true)
    })

    it('limits a player to one copy per relic and 3 copies in total', () => {
      expect(RelicService.canHold([
        {
          relic_code: 'ostrel_prism',
          state: 'held',
        },
      ], 'ostrel_prism')).toBe('already_held')
      expect(RelicService.canHold([
        {
          relic_code: 'ostrel_prism',
          state: 'held',
        },
        {
          relic_code: 'varga_eye',
          state: 'in_transit',
        },
        {
          relic_code: 'rampart_key',
          state: 'reserved',
        },
      ], 'mother_compass')).toBe('limit_reached')
      expect(RelicService.canHold([], 'mother_compass')).toBe('ok')
    })
  })

  describe('rebuild', () => {
    it('needs the completed chain, a Reliquaire 3 and reserves a copy while debiting the cost', async () => {
      const player = world.addPlayer()
      const city = world.addCity({
        player_id: player.id,
        at: {
          x: 10,
          y: 10,
        },
        reliquary: 2,
      })
      await expect(startRelicRebuild({
        player_id: player.id,
        city_id: city.id,
        relic_code: 'ostrel_prism',
        at: AT,
      })).rejects.toThrow(RelicError.CHAIN_NOT_COMPLETED)
      world.completeChain(player.id, 'ostrel_prism')
      await expect(startRelicRebuild({
        player_id: player.id,
        city_id: city.id,
        relic_code: 'ostrel_prism',
        at: AT,
      })).rejects.toThrow(RelicError.RELIQUARY_LEVEL_TOO_LOW)
      world.buildings.set(`${city.id}:${BuildingCode.RELIQUARY}`, 3)

      const before = world.stockOf(city)
      const copy = await startRelicRebuild({
        player_id: player.id,
        city_id: city.id,
        relic_code: 'ostrel_prism',
        at: AT,
      })
      expect(copy.state).toBe('reserved')
      expect(copy.rebuild_finishes_at).toBe(AT + RelicService.scaledMs(20 * 3600))
      expect(world.stockOf(city).plasma).toBe(before.plasma - 35000)
      expect(world.scheduled.map(job => job.args.kind)).toContain('rebuild-finish')
      await expect(startRelicRebuild({
        player_id: player.id,
        city_id: city.id,
        relic_code: 'ostrel_prism',
        at: AT,
      })).rejects.toThrow(RelicError.REBUILD_IN_PROGRESS)
    })

    it('refunds and releases the copy on cancel, and makes it held when the job finishes', async () => {
      const recorder = spyObjectiveRecorder()
      const player = world.addPlayer()
      const city = world.addCity({
        player_id: player.id,
        at: {
          x: 10,
          y: 10,
        },
        reliquary: 3,
      })
      world.completeChain(player.id, 'mother_compass')
      const full = world.stockOf(city).plastic
      await startRelicRebuild({
        player_id: player.id,
        city_id: city.id,
        relic_code: 'mother_compass',
        at: AT,
      })
      await cancelRelicRebuild({
        player_id: player.id,
        city_id: city.id,
      })
      expect(world.stockOf(city).plastic).toBe(full)
      expect(world.copiesOf('mother_compass').every(copy => copy.state === 'unclaimed')).toBe(true)

      const copy = await startRelicRebuild({
        player_id: player.id,
        city_id: city.id,
        relic_code: 'mother_compass',
        at: AT,
      })
      await finishRelicRebuild({
        copy_id: copy.id,
        at: copy.rebuild_finishes_at as number,
      })
      const held = world.copies.get(copy.id)
      expect(held).toMatchObject({
        state: 'held',
        city_id: city.id,
        acquired_via: 'rebuild',
      })
      expect(world.reportsOf(player.id).map(report => report.event)).toEqual([ 'rebuilt' ])
      expect(recorder.count).toHaveBeenCalledWith({
        player_id: player.id,
        counter: 'relics_obtained',
      })
      expect(world.events.some(entry => entry.event === AppEvent.RelicAcquired)).toBe(true)
    })

    it('refuses when no copy is left, without debiting anything', async () => {
      const player = world.addPlayer()
      const city = world.addCity({
        player_id: player.id,
        at: {
          x: 10,
          y: 10,
        },
        reliquary: 3,
      })
      world.completeChain(player.id, 'rampart_key', 7)
      for (const copy of world.copiesOf('rampart_key')) {
        world.copies.set(copy.id, {
          ...copy,
          state: 'held',
          player_id: 'someone',
        })
      }
      const plastic = world.stockOf(city).plastic
      await expect(startRelicRebuild({
        player_id: player.id,
        city_id: city.id,
        relic_code: 'rampart_key',
        at: AT,
      })).rejects.toThrow(RelicError.NO_COPY_LEFT)
      expect(world.stockOf(city).plastic).toBe(plastic)
    })
  })

  describe('excavation', () => {
    it('claims a copy into the expedition origin city, or the nearest city when the origin is not one', async () => {
      const player = world.addPlayer()
      const far = world.addCity({
        player_id: player.id,
        at: {
          x: 2,
          y: 2,
        },
      })
      const near = world.addCity({
        player_id: player.id,
        at: {
          x: 20,
          y: 20,
        },
      })
      const from_origin = await excavateRelic({
        player_id: player.id,
        relic_code: 'strain_heart',
        site: null,
        origin: {
          x: 2,
          y: 2,
        },
        at: AT,
      })
      expect(from_origin.result).toBe('claimed')
      expect(world.copies.get(from_origin.copy_id as string)?.city_id).toBe(far.id)

      const site = {
        id: 'dig-1',
        kind: 'dig' as const,
        type: 'dig' as const,
        cell_id: world.cellAt({
          x: 22,
          y: 22,
        }).id,
        coordinates: {
          x: 22,
          y: 22,
        },
        tier: null,
        visits_left: null,
        owner_player_id: player.id,
        chain_id: 'first_ash_censer' as const,
        chain_step: 6,
        relic_code: null,
        world_event_id: null,
        spawned_at: 0,
        expires_at: null,
        depleted_at: null,
      }
      world.sites.set(site.id, site)
      const outpost_origin = await excavateRelic({
        player_id: player.id,
        relic_code: 'first_ash_censer',
        site,
        origin: {
          x: 15,
          y: 3,
        },
        at: AT,
      })
      expect(world.copies.get(outpost_origin.copy_id as string)?.city_id).toBe(near.id)
      expect(world.sites.has(site.id)).toBe(false)
      expect(world.reportsOf(player.id).map(report => report.event)).toEqual([
        'excavated',
        'excavated',
      ])
    })

    it('answers none_left without a copy and blocked over the limits', async () => {
      const player = world.addPlayer()
      const city = world.addCity({
        player_id: player.id,
        at: {
          x: 5,
          y: 5,
        },
      })
      for (const copy of world.copiesOf('varga_eye')) {
        world.copies.set(copy.id, {
          ...copy,
          state: 'held',
          player_id: 'other',
        })
      }
      expect((await excavateRelic({
        player_id: player.id,
        relic_code: 'varga_eye',
        site: null,
        origin: {
          x: 5,
          y: 5,
        },
        at: AT,
      })).result).toBe('none_left')
      world.hold('strain_heart', city)
      expect((await excavateRelic({
        player_id: player.id,
        relic_code: 'strain_heart',
        site: null,
        origin: {
          x: 5,
          y: 5,
        },
        at: AT,
      })).result).toBe('blocked')
    })
  })

  describe('powers', () => {
    it('activates an active power: cost, cooldown, live effect row and end job', async () => {
      const recorder = spyObjectiveRecorder()
      const player = world.addPlayer()
      const city = world.addCity({
        player_id: player.id,
        at: {
          x: 10,
          y: 10,
        },
      })
      const copy = world.hold('mother_compass', city)
      const plasma = world.stockOf(city).plasma
      const result = await activateRelicPower({
        player_id: player.id,
        copy_id: copy.id,
        power_id: 'compass.corridor',
        at: AT,
      })
      expect(world.stockOf(city).plasma).toBe(plasma - 1500)
      expect(result.ends_at).toBe(AT + RelicService.scaledMs(2 * 3600))
      expect(world.copies.get(copy.id)?.cooldowns['compass.corridor']).toBe(AT + RelicService.scaledMs(24 * 3600))
      expect([ ...world.effects.values() ]).toHaveLength(1)
      expect(world.scheduled.some(job => job.args.kind === 'effect-end')).toBe(true)
      expect(recorder.count).toHaveBeenCalledWith({
        player_id: player.id,
        counter: 'relic_powers_used',
      })
      await expect(activateRelicPower({
        player_id: player.id,
        copy_id: copy.id,
        power_id: 'compass.corridor',
        at: AT + 1000,
      })).rejects.toThrow(RelicError.ON_COOLDOWN)
      await expect(activateRelicPower({
        player_id: player.id,
        copy_id: copy.id,
        power_id: 'compass.steady',
        at: AT,
      })).rejects.toThrow(RelicError.POWER_NOT_ACTIVE)

      const effects = await Factory.getRelicPort().activeEffects({
        player_id: player.id,
        at: AT + 1000,
      })
      expect(effects.some(effect => effect.power_id === 'compass.corridor' && effect.source === 'active')).toBe(true)
      expect((await Factory.getRelicPort().activeEffects({
        player_id: player.id,
        at: AT + RelicService.scaledMs(3 * 3600),
      })).some(effect => effect.source === 'active')).toBe(false)
    })

    it('reveals a hidden cell active by use, validates the target and reveals the disc', async () => {
      const player = world.addPlayer()
      const city = world.addCity({
        player_id: player.id,
        at: {
          x: 10,
          y: 10,
        },
      })
      const copy = world.hold('mother_compass', city)
      await expect(activateRelicPower({
        player_id: player.id,
        copy_id: copy.id,
        power_id: 'compass.survey',
        at: AT,
      })).rejects.toThrow(RelicError.INVALID_TARGET)
      const result = await activateRelicPower({
        player_id: player.id,
        copy_id: copy.id,
        power_id: 'compass.survey',
        target: {
          x: 15,
          y: 15,
        },
        at: AT,
      })
      expect(result.revealed).toBe(true)
      expect(result.summary.revealed_cells).toBe(41)
      expect(world.knowledge.map(entry => entry.power_id)).toEqual([ 'compass.survey' ])
      expect(world.reportsOf(player.id).map(report => report.event)).toEqual([ 'power_revealed' ])
    })

    it('refuses dormant copies and copies in transit', async () => {
      const player = world.addPlayer()
      const city = world.addCity({
        player_id: player.id,
        at: {
          x: 10,
          y: 10,
        },
      })
      const eye = world.hold('varga_eye', city, { dormant: true })
      await expect(activateRelicPower({
        player_id: player.id,
        copy_id: eye.id,
        power_id: 'eye.gaze',
        target: {
          x: 3,
          y: 3,
        },
        at: AT,
      })).rejects.toThrow(RelicError.DORMANT)
      expect(await Factory.getRelicPort().activeEffects({
        player_id: player.id,
        at: AT,
      })).toEqual([])
      const prism = world.hold('ostrel_prism', city, { state: 'in_transit' })
      await expect(activateRelicPower({
        player_id: player.id,
        copy_id: prism.id,
        power_id: 'prism.overload',
        at: AT,
      })).rejects.toThrow(RelicError.NOT_HELD)
    })

    it('« Résonance » wakes every held dormant Œil, calls the story world event and announces without the holder', async () => {
      const player = world.addPlayer()
      const other = world.addPlayer({ name: 'Autre' })
      const city = world.addCity({
        player_id: player.id,
        at: {
          x: 10,
          y: 10,
        },
      })
      const other_city = world.addCity({
        player_id: other.id,
        at: {
          x: 20,
          y: 20,
        },
      })
      const prism = world.hold('ostrel_prism', city)
      const eye = world.hold('varga_eye', other_city, { dormant: true })
      const result = await activateRelicPower({
        player_id: player.id,
        copy_id: prism.id,
        power_id: 'prism.resonance',
        at: AT,
      })
      expect(result.summary.copies_awakened).toBe(1)
      expect(world.copies.get(eye.id)?.dormant).toBe(false)
      expect(world.world_events).toEqual([
        {
          code: 'story_resonance',
          power_id: 'prism.resonance',
        },
      ])
      expect(world.copies.get(prism.id)?.cooldowns['prism.resonance']).toBe(AT + RelicService.scaledMs(7 * 24 * 3600))
      const announce = world.events.find(entry => entry.event === AppEvent.RelicWorldEffect)
      expect(announce?.payload).toEqual({
        relic_code: 'ostrel_prism',
        message: expect.stringContaining('radios'),
      })
      expect(JSON.stringify(announce?.payload)).not.toContain(player.id)
      expect(world.reportsOf(other.id).map(report => report.event)).toContain('awakened')
      // The awakened Œil schedules its seven-day world power for its holder.
      expect(world.scheduled.some(job => job.args.kind === 'world-trigger' && job.args.power_id === 'eye.gaze_back')).toBe(true)
    })

    it('fires a held_for world power once, for the same holder only', async () => {
      const player = world.addPlayer()
      const city = world.addCity({
        player_id: player.id,
        at: {
          x: 10,
          y: 10,
        },
      })
      const copy = world.hold('strain_heart', city, { acquired_at: AT })
      const fire_at = AT + RelicService.scaledMs(72 * 3600)
      await runRelicWorldTrigger({
        copy_id: copy.id,
        power_id: 'heart.swarm',
        player_id: 'someone-else',
        at: fire_at,
      })
      expect(world.triggers.size).toBe(0)
      await runRelicWorldTrigger({
        copy_id: copy.id,
        power_id: 'heart.swarm',
        player_id: player.id,
        at: AT + 1000,
      })
      expect(world.triggers.size).toBe(0)
      await runRelicWorldTrigger({
        copy_id: copy.id,
        power_id: 'heart.swarm',
        player_id: player.id,
        at: fire_at,
      })
      await runRelicWorldTrigger({
        copy_id: copy.id,
        power_id: 'heart.swarm',
        player_id: player.id,
        at: fire_at + 1000,
      })
      expect(world.triggers.size).toBe(1)
      expect(world.knowledge.map(entry => entry.power_id)).toEqual([ 'heart.swarm' ])
      expect(world.reportsOf(player.id).filter(report => report.event === 'world_effect')).toHaveLength(1)
    })
  })

  describe('studies', () => {
    it('reveals the first hidden power the player does not know, faster at higher Reliquaire levels', async () => {
      const player = world.addPlayer()
      const city = world.addCity({
        player_id: player.id,
        at: {
          x: 10,
          y: 10,
        },
        reliquary: 4,
      })
      const copy = world.hold('rampart_key', city)
      const study = await startRelicStudy({
        player_id: player.id,
        copy_id: copy.id,
        kind: 'study',
        at: AT,
      })
      expect(study.finishes_at - AT).toBe(RelicService.studyDurationMs(4))
      expect(RelicService.studySeconds(4)).toBe(Math.round(8 * 3600 * 0.8))
      await expect(startRelicStudy({
        player_id: player.id,
        copy_id: copy.id,
        kind: 'study',
        at: AT,
      })).rejects.toThrow(RelicError.STUDY_IN_PROGRESS)
      await finishRelicStudy({
        study_id: study.id,
        at: study.finishes_at,
      })
      expect(world.knowledge.map(entry => entry.power_id)).toEqual([ 'key.sentinel' ])
      await expect(startRelicStudy({
        player_id: player.id,
        copy_id: copy.id,
        kind: 'study',
        at: AT,
      })).rejects.toThrow(RelicError.NOTHING_TO_STUDY)
      await expect(startRelicStudy({
        player_id: player.id,
        copy_id: copy.id,
        kind: 'awaken',
        at: AT,
      })).rejects.toThrow(RelicError.RELIQUARY_LEVEL_TOO_LOW)
    })

    it('awakens a dormant copy after the 48 h study at level 5', async () => {
      const player = world.addPlayer()
      const city = world.addCity({
        player_id: player.id,
        at: {
          x: 10,
          y: 10,
        },
        reliquary: 5,
      })
      const eye = world.hold('varga_eye', city, { dormant: true })
      const study = await startRelicStudy({
        player_id: player.id,
        copy_id: eye.id,
        kind: 'awaken',
        at: AT,
      })
      expect(study.cost).toMatchObject({
        plasma: 30000,
        water: 3000,
      })
      await finishRelicStudy({
        study_id: study.id,
        at: study.finishes_at,
      })
      expect(world.copies.get(eye.id)?.dormant).toBe(false)
    })
  })

  describe('theft on capture', () => {
    const capture = async (city_id: string, attacker_id: string, defender_id: string, attacker_has_carrier = false) => captureCityRelics({
      city_id,
      city_coordinates: {
        x: 10,
        y: 10,
      },
      attacker_player_id: attacker_id,
      defender_player_id: defender_id,
      attacker_has_carrier,
      at: AT,
    })

    it('steals with p = 0.55 − 0.08 × Reliquaire + carriers + deltas, clamped, keeping the cooldowns', async () => {
      world.install({ random: fixedRandom({ next: [ 0.5 ] }) })
      const defender = world.addPlayer()
      const attacker = world.addPlayer({ name: 'Pillard' })
      const city = world.addCity({
        player_id: defender.id,
        at: {
          x: 10,
          y: 10,
        },
        reliquary: 1,
      })
      world.addCity({
        player_id: attacker.id,
        at: {
          x: 25,
          y: 25,
        },
      })
      const copy = world.hold('ostrel_prism', city, { cooldowns: { 'prism.overload': AT + 99 } })
      const result = await capture(city.id, attacker.id, defender.id, true)
      expect(result.entries[0]).toMatchObject({
        code: 'ostrel_prism',
        result: 'stolen',
        p_theft: 0.57,
        roll: 0.5,
      })
      expect(world.copies.get(copy.id)).toMatchObject({
        player_id: attacker.id,
        acquired_via: 'theft',
        cooldowns: { 'prism.overload': AT + 99 },
      })
    })

    it('evacuates to the best other city, treats « no refuge » as stolen and disperses what the thief cannot hold', async () => {
      world.install({
        random: fixedRandom({
          next: [
            0.95,
            0.95,
            0.05,
          ] 
        }) 
      })
      const defender = world.addPlayer()
      const attacker = world.addPlayer({ name: 'Pillard' })
      const city = world.addCity({
        player_id: defender.id,
        at: {
          x: 10,
          y: 10,
        },
      })
      const refuge = world.addCity({
        player_id: defender.id,
        at: {
          x: 28,
          y: 28,
        },
        reliquary: 2,
      })
      world.addCity({
        player_id: defender.id,
        at: {
          x: 11,
          y: 11,
        },
      })
      const key = world.hold('rampart_key', city)
      const result = await capture(city.id, attacker.id, defender.id)
      expect(result.entries[0].result).toBe('evacuated')
      expect(world.copies.get(key.id)?.city_id).toBe(refuge.id)

      // The thief already holds an Encensoir: a stolen one is dispersed.
      const lone = world.addPlayer({ name: 'Seul' })
      const lone_city = world.addCity({
        player_id: lone.id,
        at: {
          x: 5,
          y: 20,
        },
      })
      const attacker_city = world.addCity({
        player_id: attacker.id,
        at: {
          x: 20,
          y: 5,
        },
      })
      world.hold('first_ash_censer', attacker_city)
      const censer = world.hold('first_ash_censer', lone_city)
      const dispersed = await capture(lone_city.id, attacker.id, lone.id)
      expect(dispersed.entries[0]).toMatchObject({
        result: 'dispersed',
        no_refuge: true,
      })
      expect(world.copies.get(censer.id)?.state).toBe('unclaimed')
      expect(world.reportsOf(lone.id).map(report => report.event)).toContain('dispersed')
    })

    it('cancels a rebuild in the captured city without refund and disperses the copy', async () => {
      const defender = world.addPlayer()
      const attacker = world.addPlayer()
      const city = world.addCity({
        player_id: defender.id,
        at: {
          x: 10,
          y: 10,
        },
        reliquary: 3,
      })
      world.completeChain(defender.id, 'mother_compass')
      const copy = await startRelicRebuild({
        player_id: defender.id,
        city_id: city.id,
        relic_code: 'mother_compass',
        at: AT,
      })
      const result = await capture(city.id, attacker.id, defender.id)
      expect(result.entries[0].result).toBe('dispersed')
      expect(world.copies.get(copy.id)?.state).toBe('unclaimed')
    })
  })

  describe('transfer', () => {
    it('moves a copy between own cities with a duration and a cooldown, and falls back when the target is lost', async () => {
      const player = world.addPlayer()
      const from = world.addCity({
        player_id: player.id,
        at: {
          x: 1,
          y: 1,
        },
      })
      const to = world.addCity({
        player_id: player.id,
        at: {
          x: 4,
          y: 5,
        },
      })
      const fallback = world.addCity({
        player_id: player.id,
        at: {
          x: 6,
          y: 6,
        },
      })
      const copy = world.hold('mother_compass', from)
      const moving = await transferRelic({
        player_id: player.id,
        copy_id: copy.id,
        city_id: to.id,
        at: AT,
      })
      expect(moving.state).toBe('in_transit')
      // Open plain in tests: 3 diagonal steps and 1 straight one (slice 055).
      expect(moving.transit_arrive_at).toBe(AT + RelicService.transferDurationMs(Math.round((4 + 0.414 * 3) * 2500)))
      // The target city fell meanwhile: the copy lands in the nearest city still owned.
      world.cities.set(to.id, {
        ...to,
        player_id: 'enemy',
        isOwnedBy: (id: string) => id === 'enemy' 
      } as never)
      await arriveRelicTransfer({
        copy_id: copy.id,
        at: moving.transit_arrive_at as number,
      })
      expect(world.copies.get(copy.id)).toMatchObject({
        state: 'held',
        city_id: fallback.id,
      })
      await expect(transferRelic({
        player_id: player.id,
        copy_id: copy.id,
        city_id: from.id,
        at: AT + 1000,
      })).rejects.toThrow(RelicError.TRANSFER_COOLDOWN)
    })
  })

  describe('overview and world port', () => {
    it('lists copies, the catalogue the player knows and hides unrevealed powers', async () => {
      const player = world.addPlayer()
      const city = world.addCity({
        player_id: player.id,
        at: {
          x: 10,
          y: 10,
        },
        reliquary: 1,
      })
      world.chains.push({
        player_id: player.id,
        chain_id: 'rampart_key',
        step: 2,
        status: 'in_progress',
        started_at: 0,
        completed_at: null,
      })
      await adminAssignRelic({
        copy_id: world.copiesOf('ostrel_prism')[0].id,
        city_id: city.id,
        at: AT,
      })
      const overview = await getRelicOverview({
        player_id: player.id,
        at: AT,
      })
      expect(overview.limits).toEqual({
        held: 1,
        max: 3,
      })
      expect(overview.catalogue.map(entry => entry.code)).toEqual([
        'rampart_key',
        'ostrel_prism',
      ])
      const prism = overview.copies[0]
      expect(prism.relic_name).toBe('Le Prisme Ostrel')
      const resonance = prism.powers.find(power => power.id === 'prism.resonance')
      expect(resonance).toMatchObject({
        revealed: false,
        name: null,
        effects_text: [],
      })
      expect(resonance?.hint).toContain('prisme chante')
      expect(prism.powers[0].effects_text).toEqual([ '+25 % plasma dans la ville' ])
      expect(overview.catalogue[0].rebuild).toMatchObject({
        available: false,
        blocked_reason: RelicError.CHAIN_NOT_COMPLETED,
      })
      expect(overview.cities[0].theft_protection).toBe(0.08)
    })

    it('picks the excavation relic with the most unclaimed copies for a « Résurgence »', async () => {
      const player = world.addPlayer()
      const city = world.addCity({
        player_id: player.id,
        at: {
          x: 10,
          y: 10,
        },
      })
      world.hold('strain_heart', city)
      expect(await pickSurfacingCandidate()).toBe('first_ash_censer')
    })
  })

  it('a troop toll removes a share of each eligible stack of the holding city', async () => {
    const player = world.addPlayer()
    const city = world.addCity({
      player_id: player.id,
      at: {
        x: 10,
        y: 10,
      },
    })
    const troop = world.addTroops(city, TroopCode.LEGIONNAIRE, 100)
    const scout = world.addTroops(city, TroopCode.EXPLORER, 40)
    const copy = world.hold('first_ash_censer', city)
    await activateRelicPower({
      player_id: player.id,
      copy_id: copy.id,
      power_id: 'censer.starless',
      at: AT,
    })
    expect(world.troops.get(troop.id)?.count).toBe(95)
    expect(world.troops.get(scout.id)?.count).toBe(40)
    expect((await Factory.getRelicPort().activeEffects({
      player_id: player.id,
      at: AT + 1,
    })).some(effect => effect.effect.kind === 'conceal_outgoing_attacks')).toBe(true)
  })
})
